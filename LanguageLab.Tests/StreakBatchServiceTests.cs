using LanguageLab.Application.Services;
using LanguageLab.Application.Streaks;
using LanguageLab.Domain.Entities;
using LanguageLab.Infrastructure.Database;
using Microsoft.EntityFrameworkCore;

namespace LanguageLab.Tests;

public class StreakBatchServiceTests
{
    private const long UserId = 1;
    private const long Stranger = 2;
    private static readonly DateTime Now = new(2026, 12, 4, 12, 0, 0, DateTimeKind.Utc);

    private static async Task<ApplicationDbContext> ArrangeAsync()
    {
        var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

        db.Users.AddRange(
            new TelegramUser { Id = UserId, TelegramUserId = 11 },
            new TelegramUser { Id = Stranger, TelegramUserId = 22 });

        db.Dictionaries.AddRange(
            new Domain.Entities.Dictionary
            { Id = 1, Name = "published", WordsCount = 0, PublicationStatus = PublicationStatus.Published },
            new Domain.Entities.Dictionary
            { Id = 2, Name = "hidden", WordsCount = 0, OwnerId = Stranger, PublicationStatus = PublicationStatus.Private });

        await db.SaveChangesAsync();
        return db;
    }

    /// <summary>A word on the learner's "don't know" shelf, shelved <paramref name="daysAgo"/> days ago.</summary>
    private static async Task<WordPair> ShelveAsync(
        ApplicationDbContext db, long id, int daysAgo, long? ownerId = null, long? dictionaryId = 1, string? uk = "переклад")
    {
        var word = TestWords.Pair(id, $"word{id}", uk, ownerId);

        if (dictionaryId.HasValue)
        {
            word.Dictionaries = [await db.Dictionaries.SingleAsync(d => d.Id == dictionaryId.Value)];
        }

        db.Words.Add(word);
        db.UnknownWords.Add(new UnknownWord { UserId = UserId, WordPairId = id, CreatedAt = Now.AddDays(-daysAgo) });
        await db.SaveChangesAsync();

        return word;
    }

    private static StreakBatchService Service(ApplicationDbContext db) => new(db, new WordSelectionService(db));

    private static async Task<long[]> PickAsync(ApplicationDbContext db, int size = 5) =>
        (await Service(db).PickNewAsync(UserId, TestWords.Uk, size)).Select(w => w.Id).ToArray();

    [Fact]
    public async Task Pick_takes_personal_words_before_shelved_book_words()
    {
        await using var db = await ArrangeAsync();
        await ShelveAsync(db, 1, daysAgo: 10, ownerId: UserId, dictionaryId: null);
        await ShelveAsync(db, 2, daysAgo: 20, ownerId: UserId, dictionaryId: null);

        for (var id = 3; id <= 6; id++)
        {
            await ShelveAsync(db, id, daysAgo: 7 - id);
        }

        Assert.Equal(new long[] { 1, 2, 6, 5, 4 }, await PickAsync(db));
    }

    [Fact]
    public async Task Pick_orders_shared_words_newest_shelved_first()
    {
        await using var db = await ArrangeAsync();
        await ShelveAsync(db, 1, daysAgo: 3);
        await ShelveAsync(db, 2, daysAgo: 1);
        await ShelveAsync(db, 3, daysAgo: 2);

        Assert.Equal(new long[] { 2, 3, 1 }, await PickAsync(db));
    }

    [Fact]
    public async Task Pick_skips_untranslated_known_excluded_and_in_progress_words()
    {
        await using var db = await ArrangeAsync();
        await ShelveAsync(db, 1, 1);
        await ShelveAsync(db, 2, 1, uk: null);
        await ShelveAsync(db, 3, 1);
        await ShelveAsync(db, 4, 1);
        await ShelveAsync(db, 5, 1);
        db.KnownWords.Add(new KnownWord { UserId = UserId, WordPairId = 3 });
        db.ExcludedWords.Add(new ExcludedWord { UserId = UserId, WordPairId = 4 });
        db.WordProgresses.Add(new WordProgress { UserId = UserId, WordPairId = 5, Box = 1, DueAt = Now.AddDays(1) });
        await db.SaveChangesAsync();

        Assert.Equal(new long[] { 1 }, await PickAsync(db));
    }

    [Fact]
    public async Task Pick_skips_shared_words_whose_only_dictionary_is_someone_elses_private_one()
    {
        await using var db = await ArrangeAsync();
        await ShelveAsync(db, 1, 1, dictionaryId: 2);

        Assert.Empty(await PickAsync(db));
    }

    [Fact]
    public async Task Pick_never_returns_another_users_personal_word()
    {
        await using var db = await ArrangeAsync();
        await ShelveAsync(db, 1, 1, ownerId: Stranger, dictionaryId: null);

        Assert.Empty(await PickAsync(db));
    }

    /// <summary>Shelved words <paramref name="from"/>..<paramref name="to"/>, the lowest id shelved most recently.</summary>
    private static async Task ShelveRangeAsync(ApplicationDbContext db, int from, int to)
    {
        for (var id = from; id <= to; id++)
        {
            await ShelveAsync(db, id, daysAgo: id);
        }
    }

    /// <summary>Puts already shelved words in progress, the lowest id due soonest.</summary>
    private static async Task StartLearningAsync(ApplicationDbContext db, int from, int to, int firstDueInDays)
    {
        for (var id = from; id <= to; id++)
        {
            db.WordProgresses.Add(new WordProgress
            { UserId = UserId, WordPairId = id, Box = 1, DueAt = Now.AddDays(firstDueInDays + id - from) });
        }

        await db.SaveChangesAsync();
    }

    private static async Task<long[]> PickBatchAsync(ApplicationDbContext db) =>
        (await Service(db).PickAsync(UserId, TestWords.Uk)).Select(w => w.Id).ToArray();

    [Fact]
    public async Task Batch_is_half_new_words_and_half_words_in_progress_due_or_not()
    {
        await using var db = await ArrangeAsync();
        await ShelveRangeAsync(db, 1, 20);
        // 11 and 12 are overdue, the rest are still waiting for their day.
        await StartLearningAsync(db, 11, 20, firstDueInDays: -2);

        Assert.Equal(new long[] { 1, 2, 3, 4, 5, 11, 12, 13, 14, 15 }, await PickBatchAsync(db));
    }

    [Fact]
    public async Task Batch_fills_up_with_new_words_while_few_are_in_progress()
    {
        await using var db = await ArrangeAsync();
        await ShelveRangeAsync(db, 1, 14);
        await StartLearningAsync(db, 13, 14, firstDueInDays: 1);

        Assert.Equal(new long[] { 1, 2, 3, 4, 5, 6, 7, 8, 13, 14 }, await PickBatchAsync(db));
    }

    [Fact]
    public async Task Batch_fills_up_with_words_in_progress_when_new_ones_run_short()
    {
        await using var db = await ArrangeAsync();
        await ShelveRangeAsync(db, 1, 12);
        await StartLearningAsync(db, 3, 12, firstDueInDays: 1);

        Assert.Equal(new long[] { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 }, await PickBatchAsync(db));
    }

    [Fact]
    public async Task Batch_leaves_out_learned_words()
    {
        await using var db = await ArrangeAsync();
        await ShelveRangeAsync(db, 1, 2);
        db.WordProgresses.Add(new WordProgress { UserId = UserId, WordPairId = 2, Box = 5, IsLearned = true });
        await db.SaveChangesAsync();

        Assert.Equal(new long[] { 1 }, await PickBatchAsync(db));
    }

    [Fact]
    public async Task Batch_is_empty_without_a_new_word()
    {
        await using var db = await ArrangeAsync();
        await ShelveRangeAsync(db, 1, 3);
        await StartLearningAsync(db, 1, 3, firstDueInDays: -1);

        Assert.Empty(await PickBatchAsync(db));
    }

    [Fact]
    public async Task HasWords_is_true_for_a_due_word_alone()
    {
        await using var db = await ArrangeAsync();
        await ShelveAsync(db, 1, 1);
        db.WordProgresses.Add(new WordProgress { UserId = UserId, WordPairId = 1, Box = 1, DueAt = Now.AddDays(-1) });
        await db.SaveChangesAsync();

        Assert.True(await Service(db).HasWordsToLearnAsync(UserId, TestWords.Uk, Now));
    }

    [Fact]
    public async Task HasWords_is_false_with_nothing()
    {
        await using var db = await ArrangeAsync();

        Assert.False(await Service(db).HasWordsToLearnAsync(UserId, TestWords.Uk, Now));
    }

    [Fact]
    public async Task HasWords_is_false_without_a_language()
    {
        await using var db = await ArrangeAsync();
        await ShelveAsync(db, 1, 1);

        Assert.False(await Service(db).HasWordsToLearnAsync(UserId, null, Now));
    }
}
