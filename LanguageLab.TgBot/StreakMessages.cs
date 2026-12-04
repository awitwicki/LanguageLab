using LanguageLab.Application.Streaks;
using Telegram.Bot.Types;
using Telegram.Bot.Types.ReplyMarkups;

namespace LanguageLab.TgBot;

/// <summary>Everything the bot says about the streak. Pure, like <see cref="StartMessage"/>.</summary>
public static class StreakMessages
{
    public const string ButtonText = "Start exercise";

    private const string OffHint = "\n\n/streak_off turns these reminders off.";

    public const string TurnedOn =
        "Streak is on. One exercise a day keeps it going; I will remind you at 20:00 if the day is still open.";

    public const string TurnedOff = "Streak is off. No more reminders. /streak_on starts a new one.";

    public const string NoAccount = "Open the app once first, then come back for the streak.";

    public static string Reminder(int run) =>
        (run == 0
            ? "You have not practised today. One exercise starts your streak."
            : $"🔥 {run}-day streak. One exercise today keeps it going.") + OffHint;

    public static string Warning(int run, int hoursLeft)
    {
        var left = hoursLeft switch
        {
            0 => "less than an hour",
            1 => "1 hour",
            _ => $"{hoursLeft} hours",
        };

        return $"Your {run}-day streak is about to end. You have {left} left — finish one exercise before 12:00." + OffHint;
    }

    public static string Status(StreakView view)
    {
        if (!view.Subscribed)
        {
            return "Streak is off. /streak_on starts one.";
        }

        var today = view.Days[^1].Status switch
        {
            StreakDayView.Done => "Today is done.",
            StreakDayView.Paused => "Today is paused: nothing to learn.",
            _ => "Today is still open.",
        };

        return $"🔥 {view.CurrentRun}-day streak. Best: {view.BestRun}. {today}";
    }

    /// <summary>The app's address with <c>start=streak</c>, which the SPA opens straight on the exercise.</summary>
    public static string LaunchUrl(string webAppUrl)
    {
        var url = new UriBuilder(webAppUrl);
        var query = url.Query.TrimStart('?');
        url.Query = query.Length == 0 ? "start=streak" : $"{query}&start=streak";

        return url.Uri.AbsoluteUri;
    }

    /// <summary>A web_app button, so the exercise opens inside Telegram's web view.</summary>
    public static InlineKeyboardMarkup Keyboard(string webAppUrl) =>
        new(InlineKeyboardButton.WithWebApp(ButtonText, new WebAppInfo { Url = LaunchUrl(webAppUrl) }));
}
