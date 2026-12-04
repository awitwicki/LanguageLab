using LanguageLab.Domain.Entities;
using LanguageLab.Domain.IrregularVerbs;
using LanguageLab.Domain.Languages;
using LanguageLab.Domain.Pronunciation;
using LanguageLab.Infrastructure.Database;
using Microsoft.EntityFrameworkCore;

namespace LanguageLab.Tests;

public class SchemaTests
{
    private static ApplicationDbContext NewContext() =>
        new(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    /// <summary>
    /// The join table became an entity with payload, but the skip navigation must survive:
    /// LearnableQuery and the bot's buttons rely on it.
    /// </summary>
    [Fact]
    public async Task Skip_navigation_survives_payload_join()
    {
        await using var db = NewContext();

        var dictionary = new Domain.Entities.Dictionary { Id = 1, Name = "book", WordsCount = 1 };
        var word = TestWords.Pair(1, "abide", "дотримуватися");
        dictionary.Words = [word];

        db.Dictionaries.Add(dictionary);
        await db.SaveChangesAsync();

        var found = await db.Words.CountAsync(w => w.Dictionaries.Any(d => d.Id == 1));

        Assert.Equal(1, found);
    }

    /// <summary>Frequency lives on the join row, not on the word: one word has different frequencies in different books.</summary>
    [Fact]
    public async Task Frequency_is_stored_per_dictionary()
    {
        await using var db = NewContext();

        db.DictionaryWords.Add(new DictionaryWord { DictionaryId = 1, WordPairId = 1, Frequency = 47 });
        db.DictionaryWords.Add(new DictionaryWord { DictionaryId = 2, WordPairId = 1, Frequency = 3 });
        await db.SaveChangesAsync();

        var frequencies = await db.DictionaryWords
            .Where(dw => dw.WordPairId == 1)
            .OrderBy(dw => dw.DictionaryId)
            .Select(dw => dw.Frequency)
            .ToListAsync();

        Assert.Equal([47, 3], frequencies);
    }

    /// <summary>Chapters belong to a dictionary and are numbered from zero.</summary>
    [Fact]
    public async Task Chapters_belong_to_dictionary()
    {
        await using var db = NewContext();

        var dictionary = new Domain.Entities.Dictionary { Id = 1, Name = "book", WordsCount = 0 };
        dictionary.Chapters =
        [
            new Chapter { Id = 1, Order = 0, Title = "Chapter 1", WordsCount = 10 },
            new Chapter { Id = 2, Order = 1, Title = "Chapter 2", WordsCount = 12 }
        ];

        db.Dictionaries.Add(dictionary);
        await db.SaveChangesAsync();

        var titles = await db.Chapters
            .Where(c => c.DictionaryId == 1)
            .OrderBy(c => c.Order)
            .Select(c => c.Title)
            .ToListAsync();

        Assert.Equal(["Chapter 1", "Chapter 2"], titles);
    }

    /// <summary>Deleting a user takes their shelves and progress with them: no orphan rows keyed to a gone user.</summary>
    [Fact]
    public async Task Deleting_a_user_removes_their_shelves_and_progress()
    {
        await using var db = NewContext();

        var user = new TelegramUser { Id = 1, TelegramUserId = 777, CreatedAt = DateTime.UtcNow };
        var word = TestWords.Pair(1, "abide", "дотримуватися");

        db.Users.Add(user);
        db.Words.Add(word);
        db.KnownWords.Add(new KnownWord { Id = 1, UserId = 1, WordPairId = 1, CreatedAt = DateTime.UtcNow });
        db.WordProgresses.Add(new WordProgress { Id = 1, UserId = 1, WordPairId = 1, Box = 1 });
        await db.SaveChangesAsync();

        // The in-memory provider cascades through the change tracker, so the dependents
        // must be loaded for the cascade to be observable — the relational provider
        // does the same work in the database via ON DELETE CASCADE.
        await db.KnownWords.ToListAsync();
        await db.WordProgresses.ToListAsync();

        db.Users.Remove(await db.Users.FirstAsync(u => u.Id == 1));
        await db.SaveChangesAsync();

        Assert.Empty(await db.KnownWords.ToListAsync());
        Assert.Empty(await db.WordProgresses.ToListAsync());
        Assert.Single(await db.Words.ToListAsync());
    }

    /// <summary>A deleted user must not take their dictionaries with them: the book survives, ownerless.</summary>
    [Fact]
    public async Task Deleting_a_user_keeps_their_dictionaries_and_clears_the_owner()
    {
        await using var db = NewContext();

        db.Users.Add(new TelegramUser { Id = 1, TelegramUserId = 777, CreatedAt = DateTime.UtcNow });
        db.Dictionaries.Add(new Domain.Entities.Dictionary
        {
            Id = 1, Name = "Wool", WordsCount = 0, OwnerId = 1, PublicationStatus = PublicationStatus.Published,
        });
        await db.SaveChangesAsync();

        await db.Dictionaries.ToListAsync();

        db.Users.Remove(await db.Users.FirstAsync(u => u.Id == 1));
        await db.SaveChangesAsync();

        var dictionary = await db.Dictionaries.FirstAsync(d => d.Id == 1);

        Assert.Null(dictionary.OwnerId);
        Assert.Equal(PublicationStatus.Published, dictionary.PublicationStatus);
    }

    /// <summary>Login upserts by TelegramUserId, so the column must not allow a second row with the same id.</summary>
    [Fact]
    public void Telegram_user_id_is_unique()
    {
        using var db = NewContext();

        var index = db.Model
            .FindEntityType(typeof(TelegramUser))!
            .GetIndexes()
            .Single(i => i.Properties.Any(p => p.Name == nameof(TelegramUser.TelegramUserId)));

        Assert.True(index.IsUnique);
    }

    /// <summary>A personal word may spell the same as a shared one: (Word, OwnerId) is the identity, not Word alone.</summary>
    [Fact]
    public async Task A_shared_and_an_owned_word_may_share_their_spelling()
    {
        await using var db = NewContext();

        db.Users.Add(new TelegramUser { Id = 5, TelegramUserId = 555 });
        db.Words.AddRange(
            TestWords.Pair(1, "run", "бігти"),
            TestWords.Pair(2, "run", "запускати", ownerId: 5));
        await db.SaveChangesAsync();

        var shared = await db.Words.SingleAsync(w => w.Word == "run" && w.OwnerId == null);
        var owned = await db.Words.SingleAsync(w => w.Word == "run" && w.OwnerId == 5);

        Assert.Equal("бігти", (await db.WordTranslations.SingleAsync(t => t.WordPairId == shared.Id)).Text);
        Assert.Equal("запускати", (await db.WordTranslations.SingleAsync(t => t.WordPairId == owned.Id)).Text);
    }

    /// <summary>
    /// The InMemory provider enforces no index, so the model itself is the evidence: unique over
    /// (Word, OwnerId) with NULLS NOT DISTINCT keeps shared words unique among themselves.
    /// </summary>
    [Fact]
    public void Words_are_unique_per_owner_with_nulls_not_distinct()
    {
        using var db = NewContext();

        var index = db.Model.FindEntityType(typeof(WordPair))!.GetIndexes()
            .Single(i => i.Properties.Select(p => p.Name).SequenceEqual(new[] { "Word", "OwnerId" }));

        Assert.True(index.IsUnique);
        Assert.False(index.GetAreNullsDistinct());
        Assert.DoesNotContain(
            db.Model.FindEntityType(typeof(WordPair))!.GetIndexes(),
            i => i.Properties.Count == 1 && i.Properties[0].Name == "Word");
    }

    /// <summary>One personal dictionary per user, enforced by a filtered unique index on the owner.</summary>
    [Fact]
    public void A_user_has_at_most_one_personal_dictionary()
    {
        using var db = NewContext();

        var index = db.Model.FindEntityType(typeof(Domain.Entities.Dictionary))!.GetIndexes()
            .Single(i => i.GetDatabaseName() == "IX_Dictionaries_OwnerId_Personal");

        Assert.True(index.IsUnique);
        Assert.Equal("\"IsPersonal\"", index.GetFilter());
        Assert.Equal(new[] { "OwnerId" }, index.Properties.Select(p => p.Name));
    }

    /// <summary>
    /// The partial unique index that holds "one personal dictionary per user" must survive the
    /// publication-status migration, and the visibility index must move to the new column.
    /// </summary>
    [Fact]
    public void Dictionary_indexes_survive_the_publication_status_change()
    {
        using var db = NewContext();
        var entity = db.Model.FindEntityType(typeof(Domain.Entities.Dictionary))!;

        Assert.Contains(entity.GetIndexes(), i =>
            i.Properties.Select(p => p.Name).SequenceEqual(new[] { "PublicationStatus", "OwnerId" }));

        Assert.Contains(entity.GetIndexes(), i =>
            i.GetDatabaseName() == "IX_Dictionaries_OwnerId_Personal" && i.IsUnique);

        Assert.DoesNotContain(entity.GetProperties(), p => p.Name == "IsPublic");
    }

    /// <summary>A personal word has no life outside its owner: the FK cascades.</summary>
    [Fact]
    public void An_owned_word_goes_with_its_owner()
    {
        using var db = NewContext();

        var fk = db.Model.FindEntityType(typeof(WordPair))!.GetForeignKeys()
            .Single(f => f.PrincipalEntityType.ClrType == typeof(TelegramUser));

        Assert.Equal(DeleteBehavior.Cascade, fk.DeleteBehavior);
    }

    /// <summary>One star per user per chapter — the same rule the shelves follow.</summary>
    [Fact]
    public void A_chapter_is_starred_once_per_user()
    {
        using var db = NewContext();

        var index = db.Model.FindEntityType(typeof(StarredChapter))!.GetIndexes()
            .Single(i => i.Properties.Select(p => p.Name).SequenceEqual(new[] { "UserId", "ChapterId" }));

        Assert.True(index.IsUnique);
    }

    /// <summary>Deleting a dictionary cascades to its chapters and from there to everyone's stars on them.</summary>
    [Fact]
    public async Task Deleting_a_dictionary_removes_its_stars()
    {
        await using var db = NewContext();

        db.Users.Add(new TelegramUser { Id = 1, TelegramUserId = 777, CreatedAt = DateTime.UtcNow });
        db.Dictionaries.Add(new Domain.Entities.Dictionary { Id = 1, Name = "Wool", WordsCount = 0 });
        db.Chapters.Add(new Chapter { Id = 1, DictionaryId = 1, Order = 0, Title = "One", WordsCount = 0 });
        db.StarredChapters.Add(new StarredChapter { Id = 1, UserId = 1, ChapterId = 1, CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();

        // The in-memory provider cascades through the change tracker, so both levels of
        // dependents must be loaded — Postgres does the same via ON DELETE CASCADE.
        await db.Chapters.ToListAsync();
        await db.StarredChapters.ToListAsync();

        db.Dictionaries.Remove(await db.Dictionaries.FirstAsync(d => d.Id == 1));
        await db.SaveChangesAsync();

        Assert.Empty(await db.StarredChapters.ToListAsync());
        Assert.Single(await db.Users.ToListAsync());
    }

    /// <summary>A star is the user's, not the chapter's: deleting the account takes it along.</summary>
    [Fact]
    public async Task Deleting_a_user_removes_their_stars()
    {
        await using var db = NewContext();

        db.Users.Add(new TelegramUser { Id = 1, TelegramUserId = 777, CreatedAt = DateTime.UtcNow });
        db.Dictionaries.Add(new Domain.Entities.Dictionary { Id = 1, Name = "Wool", WordsCount = 0 });
        db.Chapters.Add(new Chapter { Id = 1, DictionaryId = 1, Order = 0, Title = "One", WordsCount = 0 });
        db.StarredChapters.Add(new StarredChapter { Id = 1, UserId = 1, ChapterId = 1, CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();

        await db.StarredChapters.ToListAsync();

        db.Users.Remove(await db.Users.FirstAsync(u => u.Id == 1));
        await db.SaveChangesAsync();

        Assert.Empty(await db.StarredChapters.ToListAsync());
        Assert.Single(await db.Chapters.ToListAsync());
    }

    /// <summary>The trainer upserts a word's standing by user + word, so that key must be unique.</summary>
    [Fact]
    public void A_user_has_one_pronunciation_standing_per_word()
    {
        using var db = NewContext();
        var index = db.Model
            .FindEntityType(typeof(PronunciationProgress))!
            .GetIndexes()
            .Single(i => i.Properties.Select(p => p.Name).SequenceEqual(["UserId", "Word"]));
        Assert.True(index.IsUnique);
    }

    /// <summary>The pronunciation trainer's rows hang off the user like the other trainers' do: deleting the account deletes them all.</summary>
    [Fact]
    public async Task Deleting_a_user_removes_their_pronunciation_progress_and_attempts()
    {
        await using var db = NewContext();
        var now = DateTime.UtcNow;
        db.Users.Add(new TelegramUser { Id = 1, TelegramUserId = 777, CreatedAt = now });
        db.PronunciationProgresses.Add(new PronunciationProgress { Id = 1, UserId = 1, Word = "ship", State = PronunciationState.Learning, LastSeenAt = now });
        db.PronunciationAttempts.Add(new PronunciationAttempt { Id = 1, UserId = 1, Word = "ship", Accent = Accent.Us, Transcript = "ship", Score = 90, Outcome = PronunciationOutcome.Correct, CreatedAt = now });
        await db.SaveChangesAsync();

        await db.PronunciationProgresses.ToListAsync();
        await db.PronunciationAttempts.ToListAsync();

        db.Users.Remove(await db.Users.FirstAsync(u => u.Id == 1));
        await db.SaveChangesAsync();

        Assert.Empty(await db.PronunciationProgresses.ToListAsync());
        Assert.Empty(await db.PronunciationAttempts.ToListAsync());
    }

    /// <summary>One library row per user and file: registering the same file twice must not duplicate it.</summary>
    [Fact]
    public void Reader_books_are_unique_per_user_and_file()
    {
        using var db = NewContext();

        var index = db.Model.FindEntityType(typeof(ReaderBook))!.GetIndexes().Single(i => i.IsUnique);

        Assert.Equal(["UserId", "FileHash"], index.Properties.Select(p => p.Name));
    }

    /// <summary>Every translation that exists today was typed by hand or imported: Manual is the default.</summary>
    [Fact]
    public async Task New_translations_default_to_manual()
    {
        await using var db = NewContext();

        db.Words.Add(TestWords.Pair(1, "abide", "дотримуватися"));
        await db.SaveChangesAsync();

        Assert.Equal(TranslationOrigin.Manual, (await db.WordTranslations.SingleAsync()).Origin);
    }

    [Fact]
    public async Task Verb_knowledge_and_answers_round_trip()
    {
        var now = new DateTime(2026, 9, 25, 8, 0, 0, DateTimeKind.Utc);
        await using var db = NewContext();

        db.VerbKnowledges.Add(new VerbKnowledge
        {
            Id = 1, UserId = 1, Verb = "go", Mastery = 0.72, Streak = 3, Answers = 5, Knows = 4, LastAnsweredAt = now,
        });
        db.VerbAnswers.Add(new VerbAnswer
        {
            Id = 1, UserId = 1, Verb = "go", PromptForm = PromptForm.V2, Known = true,
            ResponseMs = 1200, Mode = DrillMode.Batch, Group = 4, CreatedAt = now,
        });
        await db.SaveChangesAsync();

        var knowledge = await db.VerbKnowledges.SingleAsync();
        var answer = await db.VerbAnswers.SingleAsync();

        Assert.Equal(0.72, knowledge.Mastery);
        Assert.Equal(PromptForm.V2, answer.PromptForm);
        Assert.Equal(DrillMode.Batch, answer.Mode);
        Assert.Equal(4, answer.Group);
    }

    /// <summary>A free run over every stage belongs to no single stage.</summary>
    [Fact]
    public async Task An_answer_can_belong_to_no_stage()
    {
        await using var db = NewContext();

        db.VerbAnswers.Add(new VerbAnswer
        {
            Id = 1, UserId = 1, Verb = "go", PromptForm = PromptForm.V1, Known = false,
            ResponseMs = 4000, Mode = DrillMode.Free, Group = null,
            CreatedAt = new DateTime(2026, 9, 25, 8, 0, 0, DateTimeKind.Utc),
        });
        await db.SaveChangesAsync();

        Assert.Null((await db.VerbAnswers.SingleAsync()).Group);
    }

    [Fact]
    public void One_knowledge_row_per_user_and_verb()
    {
        using var db = NewContext();

        var index = db.Model
            .FindEntityType(typeof(VerbKnowledge))!
            .GetIndexes()
            .Single(i => i.Properties.Select(p => p.Name).SequenceEqual(["UserId", "Verb"]));

        Assert.True(index.IsUnique);
    }

    [Fact]
    public void A_word_translation_is_unique_per_word_and_language()
    {
        using var db = NewContext();
        var index = db.Model.FindEntityType(typeof(WordTranslation))!.GetIndexes()
            .Single(i => i.Properties.Select(p => p.Name).SequenceEqual(["WordPairId", "Language"]));

        Assert.True(index.IsUnique);
    }

    [Fact]
    public void Language_columns_are_capped_at_the_catalog_length()
    {
        using var db = NewContext();

        Assert.Equal(LearnerLanguages.CodeMaxLength,
            db.Model.FindEntityType(typeof(WordTranslation))!.FindProperty("Language")!.GetMaxLength());
        Assert.Equal(LearnerLanguages.CodeMaxLength,
            db.Model.FindEntityType(typeof(TelegramUser))!.FindProperty("Language")!.GetMaxLength());
        Assert.Equal(LearnerLanguages.CodeMaxLength,
            db.Model.FindEntityType(typeof(Training))!.FindProperty("Language")!.GetMaxLength());
        Assert.Equal(LearnerLanguages.CodeMaxLength,
            db.Model.FindEntityType(typeof(TranslationJob))!.FindProperty("Language")!.GetMaxLength());
    }

    /// <summary>
    /// The queue is idempotent per (dictionary, language) and relies on the database for it when
    /// two enqueues race. InMemory enforces no index, so the model is the evidence.
    /// </summary>
    [Fact]
    public void A_dictionary_has_one_translation_job_per_language()
    {
        using var db = NewContext();

        var index = db.Model.FindEntityType(typeof(TranslationJob))!.GetIndexes()
            .Single(i => i.Properties.Select(p => p.Name).SequenceEqual(new[] { "DictionaryId", "Language" }));

        Assert.True(index.IsUnique);
    }

    /// <summary>The worker's pick filters on Status and orders by LastProcessedAt.</summary>
    [Fact]
    public void Translation_jobs_are_indexed_for_the_workers_pick()
    {
        using var db = NewContext();

        var index = db.Model.FindEntityType(typeof(TranslationJob))!.GetIndexes()
            .Single(i => i.Properties.Select(p => p.Name).SequenceEqual(new[] { "Status", "LastProcessedAt" }));

        Assert.False(index.IsUnique);
    }

    /// <summary>A deleted dictionary takes its translation jobs with it.</summary>
    [Fact]
    public void A_translation_job_goes_with_its_dictionary()
    {
        using var db = NewContext();

        var fk = db.Model.FindEntityType(typeof(TranslationJob))!.GetForeignKeys()
            .Single(f => f.PrincipalEntityType.ClrType == typeof(Domain.Entities.Dictionary));

        Assert.Equal(DeleteBehavior.Cascade, fk.DeleteBehavior);
    }

    /// <summary>One streak subscription per account, and one record per account and calendar day.</summary>
    [Theory]
    [InlineData(typeof(StreakSubscription), new[] { "UserId" })]
    [InlineData(typeof(StreakDay), new[] { "UserId", "Day" })]
    public void Streak_rows_are_unique(Type entity, string[] columns)
    {
        using var db = NewContext();

        var index = db.Model.FindEntityType(entity)!.GetIndexes()
            .Single(i => i.Properties.Select(p => p.Name).SequenceEqual(columns));

        Assert.True(index.IsUnique);
    }

    /// <summary>A deleted account takes its streak with it.</summary>
    [Theory]
    [InlineData(typeof(StreakSubscription))]
    [InlineData(typeof(StreakDay))]
    public void Streak_rows_go_with_their_account(Type entity)
    {
        using var db = NewContext();

        var fk = db.Model.FindEntityType(entity)!.GetForeignKeys()
            .Single(f => f.PrincipalEntityType.ClrType == typeof(TelegramUser));

        Assert.Equal(DeleteBehavior.Cascade, fk.DeleteBehavior);
    }

    /// <summary>
    /// The migrations and their snapshot describe the model exactly — the same check
    /// MigrateAsync makes at startup, where a mismatch would stop the app. Needs no database:
    /// the Npgsql provider only compares the model with the snapshot.
    /// </summary>
    [Fact]
    public void The_migrations_cover_the_model()
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=model-check")
            .Options);

        Assert.False(db.Database.HasPendingModelChanges());
    }
}
