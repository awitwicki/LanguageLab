using LanguageLab.Domain.Entities;
using LanguageLab.Infrastructure.Database;
using Microsoft.EntityFrameworkCore;

namespace LanguageLab.Application.Streaks;

public enum StreakDayView
{
    /// <summary>Before the subscription began, or no subscription at all.</summary>
    None,
    Done,
    Paused,
    Missed,
    /// <summary>Can still be completed.</summary>
    Open
}

public sealed record StreakDayEntry(DateOnly Day, StreakDayView Status);

/// <summary>What the site and the bot show. Days run oldest first and end with the learner's today.</summary>
public sealed record StreakView(
    bool Subscribed,
    int CurrentRun,
    int BestRun,
    DateTime? YesterdayOpenUntilUtc,
    IReadOnlyList<StreakDayEntry> Days);

/// <summary>
/// The daily streak: subscribing, crediting a finished exercise to a day, and reading the
/// standing back. Every date is a calendar day in the learner's time zone (<see cref="StreakClock"/>).
/// </summary>
public class StreakService
{
    public const int DaysShown = 14;

    private readonly ApplicationDbContext _dbContext;

    public StreakService(ApplicationDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    /// <summary>Starts a fresh run from today; an active subscription is left as it is. False for no such user.</summary>
    public async Task<bool> SubscribeAsync(long userId, DateTime nowUtc)
    {
        var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == userId);

        if (user == null)
        {
            return false;
        }

        var subscription = await FindAsync(userId);

        if (subscription is { IsActive: true })
        {
            return true;
        }

        if (subscription == null)
        {
            subscription = new StreakSubscription { UserId = userId };
            _dbContext.StreakSubscriptions.Add(subscription);
        }

        subscription.IsActive = true;
        subscription.StartedOn = StreakClock.LocalDate(nowUtc, user.TimeZone);
        subscription.ReminderSentFor = null;
        subscription.WarningSentFor = null;

        await _dbContext.SaveChangesAsync();

        return true;
    }

    /// <summary>Stops the counting and the messages. The best run is kept.</summary>
    public async Task UnsubscribeAsync(long userId)
    {
        var subscription = await FindAsync(userId);

        if (subscription is not { IsActive: true })
        {
            return;
        }

        subscription.IsActive = false;
        await _dbContext.SaveChangesAsync();
    }

    /// <summary>
    /// Records a finished exercise. A missed yesterday that is still open takes it — and only
    /// yesterday; otherwise it counts for today. Without a subscription nothing is recorded.
    /// </summary>
    public async Task CreditAsync(long userId, DateTime nowUtc)
    {
        var subscription = await FindAsync(userId);

        if (subscription is not { IsActive: true })
        {
            return;
        }

        var localNow = StreakClock.LocalNow(nowUtc, await TimeZoneOfAsync(userId));
        var today = DateOnly.FromDateTime(localNow);
        var days = new Dictionary<DateOnly, StreakDayStatus>(await DaysAsync(userId, subscription.StartedOn));
        var target = StreakRun.IsYesterdayOpen(days, subscription.StartedOn, localNow) ? today.AddDays(-1) : today;

        var row = await _dbContext.StreakDays.FirstOrDefaultAsync(d => d.UserId == userId && d.Day == target);

        if (row is { Status: StreakDayStatus.Done })
        {
            return;
        }

        if (row == null)
        {
            row = new StreakDay { UserId = userId, Day = target };
            _dbContext.StreakDays.Add(row);
        }

        row.Status = StreakDayStatus.Done;
        days[target] = StreakDayStatus.Done;

        subscription.BestRun = Math.Max(subscription.BestRun, StreakRun.Current(days, subscription.StartedOn, localNow));

        await _dbContext.SaveChangesAsync();
    }

    public async Task<StreakView> GetAsync(long userId, DateTime nowUtc)
    {
        var timeZone = await TimeZoneOfAsync(userId);
        var localNow = StreakClock.LocalNow(nowUtc, timeZone);
        var today = DateOnly.FromDateTime(localNow);
        var yesterday = today.AddDays(-1);
        var shown = Enumerable.Range(0, DaysShown).Select(i => today.AddDays(i - DaysShown + 1)).ToList();
        var subscription = await FindAsync(userId);

        if (subscription is not { IsActive: true })
        {
            return new StreakView(false, 0, subscription?.BestRun ?? 0, null,
                shown.Select(day => new StreakDayEntry(day, StreakDayView.None)).ToList());
        }

        var startedOn = subscription.StartedOn;
        var days = await DaysAsync(userId, startedOn);
        var yesterdayOpen = StreakRun.IsYesterdayOpen(days, startedOn, localNow);

        StreakDayView ViewOf(DateOnly day)
        {
            if (day < startedOn)
            {
                return StreakDayView.None;
            }

            if (days.TryGetValue(day, out var status))
            {
                return status == StreakDayStatus.Done ? StreakDayView.Done : StreakDayView.Paused;
            }

            return day == today || (day == yesterday && yesterdayOpen) ? StreakDayView.Open : StreakDayView.Missed;
        }

        return new StreakView(
            true,
            StreakRun.Current(days, startedOn, localNow),
            subscription.BestRun,
            yesterdayOpen ? StreakClock.GraceEndUtc(yesterday, timeZone) : null,
            shown.Select(day => new StreakDayEntry(day, ViewOf(day))).ToList());
    }

    /// <summary>The recorded days from <paramref name="from"/> on.</summary>
    public async Task<IReadOnlyDictionary<DateOnly, StreakDayStatus>> DaysAsync(long userId, DateOnly from) =>
        await _dbContext.StreakDays
            .Where(d => d.UserId == userId && d.Day >= from)
            .ToDictionaryAsync(d => d.Day, d => d.Status);

    private Task<StreakSubscription?> FindAsync(long userId) =>
        _dbContext.StreakSubscriptions.FirstOrDefaultAsync(s => s.UserId == userId);

    private Task<string?> TimeZoneOfAsync(long userId) =>
        _dbContext.Users.Where(u => u.Id == userId).Select(u => u.TimeZone).FirstOrDefaultAsync();
}
