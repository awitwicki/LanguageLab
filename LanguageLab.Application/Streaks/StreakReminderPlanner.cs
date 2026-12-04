using LanguageLab.Domain.Entities;
using LanguageLab.Infrastructure.Database;
using Microsoft.EntityFrameworkCore;

namespace LanguageLab.Application.Streaks;

public enum StreakMessageKind
{
    /// <summary>The evening nudge: today is still open.</summary>
    Reminder,
    /// <summary>The midnight one: yesterday was missed and can be made up until noon.</summary>
    Warning
}

/// <summary>
/// One message owed right now. <paramref name="ForDay"/> is the day it is about, in the learner's
/// zone; <paramref name="HoursLeft"/> is how long a warning's day can still be made up, to the
/// nearest hour.
/// </summary>
public sealed record StreakMessage(
    long UserId, long TelegramUserId, StreakMessageKind Kind, DateOnly ForDay, int Run, int HoursLeft = 0);

/// <summary>
/// Decides who is owed a reminder or a warning, and records the pause for a learner who had
/// nothing to learn. It works in windows rather than at exact minutes and remembers what went
/// out, so a restart catches up and never repeats.
/// </summary>
public class StreakReminderPlanner
{
    private readonly ApplicationDbContext _dbContext;
    private readonly StreakService _streaks;
    private readonly StreakBatchService _batch;

    public StreakReminderPlanner(ApplicationDbContext dbContext, StreakService streaks, StreakBatchService batch)
    {
        _dbContext = dbContext;
        _streaks = streaks;
        _batch = batch;
    }

    public async Task<IReadOnlyList<StreakMessage>> PlanAsync(DateTime nowUtc)
    {
        var subscribers = await _dbContext.StreakSubscriptions
            .Where(s => s.IsActive && !s.User.IsBanned)
            .Select(s => new { Subscription = s, s.User.TelegramUserId, s.User.TimeZone, s.User.Language })
            .ToListAsync();

        var messages = new List<StreakMessage>();

        foreach (var subscriber in subscribers)
        {
            var subscription = subscriber.Subscription;
            var localNow = StreakClock.LocalNow(nowUtc, subscriber.TimeZone);
            var today = DateOnly.FromDateTime(localNow);
            var yesterday = today.AddDays(-1);

            // Outside both windows there is nothing to decide, and no days worth reading.
            if (!StreakClock.InReminderWindow(localNow) && !StreakClock.InGraceWindow(localNow))
            {
                continue;
            }

            var days = await _streaks.DaysAsync(subscription.UserId, subscription.StartedOn);

            if (StreakClock.InReminderWindow(localNow)
                && !days.ContainsKey(today)
                && subscription.ReminderSentFor != today)
            {
                if (await _batch.HasWordsToLearnAsync(subscription.UserId, subscriber.Language, nowUtc))
                {
                    messages.Add(new StreakMessage(
                        subscription.UserId, subscriber.TelegramUserId, StreakMessageKind.Reminder, today,
                        StreakRun.Current(days, subscription.StartedOn, localNow)));
                }
                else
                {
                    await PauseAsync(subscription.UserId, today);
                }
            }

            if (StreakRun.IsYesterdayOpen(days, subscription.StartedOn, localNow)
                && subscription.WarningSentFor != yesterday)
            {
                // No reminder went out for that day (the bot was down): a pause must not depend
                // on the bot having been up at 20:00.
                if (subscription.ReminderSentFor != yesterday
                    && !await _batch.HasWordsToLearnAsync(subscription.UserId, subscriber.Language, nowUtc))
                {
                    await PauseAsync(subscription.UserId, yesterday);
                }
                else
                {
                    messages.Add(new StreakMessage(
                        subscription.UserId, subscriber.TelegramUserId, StreakMessageKind.Warning, yesterday,
                        StreakRun.EndingAt(days, subscription.StartedOn, yesterday.AddDays(-1)),
                        HoursUntil(StreakClock.GraceEndUtc(yesterday, subscriber.TimeZone), nowUtc)));
                }
            }
        }

        return messages;
    }

    public async Task MarkSentAsync(StreakMessage message)
    {
        var subscription = await _dbContext.StreakSubscriptions.FirstOrDefaultAsync(s => s.UserId == message.UserId);

        if (subscription == null)
        {
            return;
        }

        if (message.Kind == StreakMessageKind.Reminder)
        {
            subscription.ReminderSentFor = message.ForDay;
        }
        else
        {
            subscription.WarningSentFor = message.ForDay;
        }

        await _dbContext.SaveChangesAsync();
    }

    private static int HoursUntil(DateTime end, DateTime nowUtc) =>
        (int)Math.Round((end - nowUtc).TotalHours, MidpointRounding.AwayFromZero);

    private async Task PauseAsync(long userId, DateOnly day)
    {
        _dbContext.StreakDays.Add(new StreakDay { UserId = userId, Day = day, Status = StreakDayStatus.Paused });
        await _dbContext.SaveChangesAsync();
    }
}
