using LanguageLab.Application.Streaks;

namespace LanguageLab.Tests;

public class StreakClockTests
{
    private static readonly DateTime LateEvening = new(2026, 12, 3, 23, 30, 0, DateTimeKind.Utc);

    [Fact]
    public void LocalDate_follows_the_zone()
    {
        Assert.Equal(new DateOnly(2026, 12, 4), StreakClock.LocalDate(LateEvening, "Europe/Warsaw"));
        Assert.Equal(new DateOnly(2026, 12, 3), StreakClock.LocalDate(LateEvening, null));
    }

    [Fact]
    public void Unknown_zone_reads_as_utc()
    {
        Assert.Equal(StreakClock.LocalDate(LateEvening, null), StreakClock.LocalDate(LateEvening, "Mars/Olympus"));
        Assert.False(StreakClock.IsKnownZone("Mars/Olympus"));
        Assert.False(StreakClock.IsKnownZone(null));
        Assert.False(StreakClock.IsKnownZone("  "));
        Assert.True(StreakClock.IsKnownZone("Europe/Kyiv"));
    }

    // Browsers still report these; the server images ship only the current names.
    [Theory]
    [InlineData("Europe/Kiev", "Europe/Kyiv")]
    [InlineData("Asia/Calcutta", "Asia/Kolkata")]
    [InlineData("Asia/Saigon", "Asia/Ho_Chi_Minh")]
    [InlineData("America/Buenos_Aires", "America/Argentina/Buenos_Aires")]
    [InlineData("Europe/Warsaw", "Europe/Warsaw")]
    public void An_old_browser_name_has_a_current_one(string reported, string current) =>
        Assert.Equal(current, StreakClock.CurrentZoneId(reported));

    [Fact]
    public void Every_current_name_in_the_table_is_a_zone() =>
        Assert.All(StreakClock.RenamedZones.Values, id => Assert.True(StreakClock.IsKnownZone(id), id));

    [Theory]
    [InlineData(19, 59, false, false)]
    [InlineData(20, 0, true, false)]
    [InlineData(23, 59, true, false)]
    [InlineData(0, 0, false, true)]
    [InlineData(11, 59, false, true)]
    [InlineData(12, 0, false, false)]
    public void Windows(int hour, int minute, bool reminder, bool grace)
    {
        var local = new DateTime(2026, 12, 4, hour, minute, 0);

        Assert.Equal(reminder, StreakClock.InReminderWindow(local));
        Assert.Equal(grace, StreakClock.InGraceWindow(local));
    }

    [Fact]
    public void GraceEnd_is_noon_wall_clock() =>
        Assert.Equal(
            new DateTime(2026, 12, 4, 11, 0, 0, DateTimeKind.Utc),
            StreakClock.GraceEndUtc(new DateOnly(2026, 12, 3), "Europe/Warsaw"));

    // Clocks go forward in the night of 29 March, so that day's noon is an hour earlier in UTC.
    [Fact]
    public void GraceEnd_across_a_dst_change() =>
        Assert.Equal(
            new DateTime(2026, 3, 29, 10, 0, 0, DateTimeKind.Utc),
            StreakClock.GraceEndUtc(new DateOnly(2026, 3, 28), "Europe/Warsaw"));
}
