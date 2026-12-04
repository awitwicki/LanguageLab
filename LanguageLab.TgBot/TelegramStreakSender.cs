using LanguageLab.Application.Streaks;
using Telegram.Bot;

namespace LanguageLab.TgBot;

public sealed class TelegramStreakSender : IStreakSender
{
    private readonly ITelegramBotClient _bot;
    private readonly BotOptions _options;

    public TelegramStreakSender(ITelegramBotClient bot, BotOptions options)
    {
        _bot = bot;
        _options = options;
    }

    public Task SendAsync(StreakMessage message, CancellationToken cancellationToken) =>
        _bot.SendMessage(
            // A private chat's id is the user's own.
            message.TelegramUserId,
            message.Kind == StreakMessageKind.Reminder
                ? StreakMessages.Reminder(message.Run)
                : StreakMessages.Warning(message.Run, message.HoursLeft),
            replyMarkup: StreakMessages.Keyboard(_options.WebAppUrl),
            cancellationToken: cancellationToken);
}
