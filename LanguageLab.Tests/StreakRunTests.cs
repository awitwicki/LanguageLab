using LanguageLab.Application.Streaks;
using LanguageLab.Domain.Entities;

namespace LanguageLab.Tests;

public class StreakRunTests
{
    private const StreakDayStatus D = StreakDayStatus.Done;
    private const StreakDayStatus P = StreakDayStatus.Paused;

    private static readonly DateOnly Today = new(2026, 12, 4);
    private static readonly DateOnly Long = Today.AddDays(-30);

    private static Dictionary<DateOnly, StreakDayStatus> Days(params (int Offset, StreakDayStatus Status)[] days) =>
        days.ToDictionary(d => Today.AddDays(d.Offset), d => d.Status);

    private static DateTime At(int hour) => Today.ToDateTime(new TimeOnly(hour, 0));

    [Fact]
    public void EndingAt_counts_consecutive_done_days() =>
        Assert.Equal(3, StreakRun.EndingAt(Days((-2, D), (-1, D), (0, D)), Long, Today));

    [Fact]
    public void EndingAt_walks_through_a_pause_without_counting_it() =>
        Assert.Equal(2, StreakRun.EndingAt(Days((-2, D), (-1, P), (0, D)), Long, Today));

    [Fact]
    public void EndingAt_stops_at_a_gap() =>
        Assert.Equal(1, StreakRun.EndingAt(Days((-3, D), (-1, D)), Long, Today.AddDays(-1)));

    [Fact]
    public void EndingAt_ignores_days_before_the_subscription() =>
        Assert.Equal(1, StreakRun.EndingAt(Days((-2, D), (-1, D)), Today.AddDays(-1), Today.AddDays(-1)));

    [Fact]
    public void Yesterday_is_open_before_noon_when_there_is_a_run_to_save()
    {
        Assert.True(StreakRun.IsYesterdayOpen(Days((-2, D)), Long, At(9)));
        Assert.False(StreakRun.IsYesterdayOpen(Days((-2, D)), Long, At(12)));
    }

    [Fact]
    public void Yesterday_is_not_open_without_a_run_a_gap_or_a_subscription_that_old()
    {
        Assert.False(StreakRun.IsYesterdayOpen(Days(), Long, At(9)));
        Assert.False(StreakRun.IsYesterdayOpen(Days((-2, D), (-1, D)), Long, At(9)));
        Assert.False(StreakRun.IsYesterdayOpen(Days((-2, D)), Today, At(9)));
    }

    [Fact]
    public void Current_includes_today_once_done() =>
        Assert.Equal(2, StreakRun.Current(Days((-1, D), (0, D)), Long, At(9)));

    [Fact]
    public void Current_keeps_yesterdays_run_while_today_is_open() =>
        Assert.Equal(2, StreakRun.Current(Days((-2, D), (-1, D)), Long, At(15)));

    [Fact]
    public void Current_keeps_the_run_during_the_grace_and_loses_it_after()
    {
        Assert.Equal(1, StreakRun.Current(Days((-2, D)), Long, At(9)));
        Assert.Equal(0, StreakRun.Current(Days((-2, D)), Long, At(13)));
    }

    [Fact]
    public void A_pause_alone_is_no_run() =>
        Assert.Equal(0, StreakRun.Current(Days((-1, P)), Long, At(15)));

    [Fact]
    public void A_pause_neither_extends_nor_breaks_the_run() =>
        Assert.Equal(1, StreakRun.Current(Days((-3, D), (-2, P), (-1, P)), Long, At(15)));
}
