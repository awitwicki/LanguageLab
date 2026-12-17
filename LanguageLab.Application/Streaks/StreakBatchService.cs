using LanguageLab.Application.Services;
using LanguageLab.Application.Translation;
using LanguageLab.Domain.Entities;
using LanguageLab.Domain.Training;
using LanguageLab.Infrastructure.Database;
using Microsoft.EntityFrameworkCore;

namespace LanguageLab.Application.Streaks;

/// <summary>
/// Picks the words of the daily streak's exercise: half new, half already in progress. Unlike an
/// ordinary batch it has no dictionary scope. Among the new ones the words the learner added by
/// hand come first, then whatever they most recently marked "don't know" in any book; the old ones
/// are those closest to their review.
/// </summary>
public class StreakBatchService
{
    public const int Size = 10;
    public const int NewWords = Size / 2;

    private readonly ApplicationDbContext _dbContext;
    private readonly WordSelectionService _selection;

    public StreakBatchService(ApplicationDbContext dbContext, WordSelectionService selection)
    {
        _dbContext = dbContext;
        _selection = selection;
    }

    /// <summary>
    /// The exercise's words, new ones first: <see cref="NewWords"/> new and the rest old, either
    /// side filling the places the other cannot. Empty when there is no new word — the streak
    /// then falls back to a review of what is due.
    /// </summary>
    public async Task<IReadOnlyList<TranslatedWord>> PickAsync(long userId, string language)
    {
        var fresh = await PickNewAsync(userId, language, Size);

        if (fresh.Count == 0)
        {
            return [];
        }

        var old = await _selection.GetSoonestDueWordsAsync(userId, language, Size);
        var oldTake = Math.Min(old.Count, Math.Max(Size - NewWords, Size - fresh.Count));
        var freshTake = Math.Min(fresh.Count, Size - oldTake);

        return [.. fresh.Take(freshTake), .. old.Take(oldTake)];
    }

    /// <summary>Up to <paramref name="size"/> learnable words: personal ones first, each group newest shelved first.</summary>
    public async Task<IReadOnlyList<TranslatedWord>> PickNewAsync(long userId, string language, int size)
    {
        var learnable = _selection.LearnableAmong(_dbContext.Words, userId, language);

        var ids = await NewestShelvedAsync(learnable.Where(w => w.OwnerId == userId), userId, size);

        if (ids.Count < size)
        {
            // A shared word counts only while a dictionary the learner can still see holds it.
            var shared = learnable.Where(w => w.OwnerId == null && w.Dictionaries.Any(
                d => d.PublicationStatus == PublicationStatus.Published || d.OwnerId == userId));

            ids.AddRange(await NewestShelvedAsync(shared, userId, size - ids.Count));
        }

        if (ids.Count == 0)
        {
            return [];
        }

        var words = await _dbContext.Words
            .Where(w => ids.Contains(w.Id))
            .Translated(language)
            .ToListAsync();

        return ids.Select(id => words.First(w => w.Id == id)).ToList();
    }

    /// <summary>Whether the streak's exercise has anything to ask: a new word, or a word due for review.</summary>
    public async Task<bool> HasWordsToLearnAsync(long userId, string? language, DateTime nowUtc)
    {
        if (language == null)
        {
            return false;
        }

        return (await PickNewAsync(userId, language, 1)).Count > 0
            || await _selection.CountDueAsync(userId, language, nowUtc) > 0;
    }

    private Task<List<long>> NewestShelvedAsync(IQueryable<WordPair> words, long userId, int take) =>
        words
            .Join(
                _dbContext.UnknownWords.Where(u => u.UserId == userId),
                w => w.Id,
                u => u.WordPairId,
                (w, u) => new { w.Id, u.CreatedAt })
            .OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id)
            .Take(take)
            .Select(x => x.Id)
            .ToListAsync();
}
