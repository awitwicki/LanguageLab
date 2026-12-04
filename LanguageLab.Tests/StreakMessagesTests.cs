using LanguageLab.Application.Streaks;
using LanguageLab.TgBot;

namespace LanguageLab.Tests;

public class StreakMessagesTests
{
    private static StreakView View(bool subscribed, int run, int best, StreakDayView today) =>
        new(subscribed, run, best, null, [new StreakDayEntry(new DateOnly(2026, 12, 4), today)]);

    [Theory]
    [InlineData("https://l.kodzuverse.com", "https://l.kodzuverse.com/?start=streak")]
    [InlineData("https://l.kodzuverse.com/app/", "https://l.kodzuverse.com/app/?start=streak")]
    [InlineData("https://l.kodzuverse.com/?x=1", "https://l.kodzuverse.com/?x=1&start=streak")]
    public void LaunchUrl_adds_the_start_parameter(string app, string expected) =>
        Assert.Equal(expected, StreakMessages.LaunchUrl(app));

    // web_app, not url: the exercise must open inside Telegram's web view.
    [Fact]
    public void Keyboard_is_one_web_app_button()
    {
        var button = Assert.Single(Assert.Single(StreakMessages.Keyboard("https://l.kodzuverse.com").InlineKeyboard));

        Assert.Equal("Start exercise", button.Text);
        Assert.Equal("https://l.kodzuverse.com/?start=streak", button.WebApp?.Url);
        Assert.Null(button.Url);
    }

    [Fact]
    public void Reminder_and_warning_copy()
    {
        Assert.Equal(
            "You have not practised today. One exercise starts your streak.\n\n/streak_off turns these reminders off.",
            StreakMessages.Reminder(0));
        Assert.Equal(
            "🔥 1-day streak. One exercise today keeps it going.\n\n/streak_off turns these reminders off.",
            StreakMessages.Reminder(1));
        Assert.Equal(
            "Your 12-day streak is about to end. You have 12 hours left — finish one exercise before 12:00.\n\n" +
            "/streak_off turns these reminders off.",
            StreakMessages.Warning(12, 12));
    }

    [Theory]
    [InlineData(3, "You have 3 hours left")]
    [InlineData(1, "You have 1 hour left")]
    [InlineData(0, "You have less than an hour left")]
    public void Warning_states_the_time_left(int hours, string expected) =>
        Assert.Contains(expected + " — finish one exercise before 12:00.", StreakMessages.Warning(2, hours));

    [Theory]
    [InlineData(StreakDayView.Done, "🔥 3-day streak. Best: 9. Today is done.")]
    [InlineData(StreakDayView.Open, "🔥 3-day streak. Best: 9. Today is still open.")]
    [InlineData(StreakDayView.Paused, "🔥 3-day streak. Best: 9. Today is paused: nothing to learn.")]
    public void Status_of_a_subscriber(StreakDayView today, string expected) =>
        Assert.Equal(expected, StreakMessages.Status(View(true, 3, 9, today)));

    [Fact]
    public void Status_without_a_subscription() =>
        Assert.Equal("Streak is off. /streak_on starts one.", StreakMessages.Status(View(false, 0, 9, StreakDayView.None)));
}
