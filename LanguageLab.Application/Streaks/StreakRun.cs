using LanguageLab.Domain.Entities;

namespace LanguageLab.Application.Streaks;

/// <summary>
/// The arithmetic of a run over the recorded days. A day with no row is a missed day; a paused
/// day is walked through without counting.
/// </summary>
public static class StreakRun
{
    /// <summary>Done days walking back from <paramref name="day"/>, until a gap or the subscription's start.</summary>
    public static int EndingAt(IReadOnlyDictionary<DateOnly, StreakDayStatus> days, DateOnly startedOn, DateOnly day)
    {
        var run = 0;

        for (var current = day; current >= startedOn && days.TryGetValue(current, out var status); current = current.AddDays(-1))
        {
            if (status == StreakDayStatus.Done)
            {
                run++;
            }
        }

        return run;
    }

    /// <summary>Yesterday can still be made up: it is before noon, it was missed, and there is a run to save.</summary>
    public static bool IsYesterdayOpen(
        IReadOnlyDictionary<DateOnly, StreakDayStatus> days, DateOnly startedOn, DateTime localNow)
    {
        var yesterday = DateOnly.FromDateTime(localNow).AddDays(-1);

        return StreakClock.InGraceWindow(localNow)
            && yesterday >= startedOn
            && !days.ContainsKey(yesterday)
            && EndingAt(days, startedOn, yesterday.AddDays(-1)) > 0;
    }

    /// <summary>The run the learner has right now; today being still open does not end it.</summary>
    public static int Current(IReadOnlyDictionary<DateOnly, StreakDayStatus> days, DateOnly startedOn, DateTime localNow)
    {
        var today = DateOnly.FromDateTime(localNow);
        var yesterday = today.AddDays(-1);

        if (days.ContainsKey(today))
        {
            return EndingAt(days, startedOn, today);
        }

        if (days.ContainsKey(yesterday))
        {
            return EndingAt(days, startedOn, yesterday);
        }

        return IsYesterdayOpen(days, startedOn, localNow)
            ? EndingAt(days, startedOn, yesterday.AddDays(-1))
            : 0;
    }
}
