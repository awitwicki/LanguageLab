using LanguageLab.Application.Streaks;
using LanguageLab.Infrastructure.Database;
using Microsoft.EntityFrameworkCore;

namespace LanguageLab.TgBot;

/// <summary>
/// <c>/streak_on</c>, <c>/streak_off</c> and <c>/streak</c>. The account is the one that signs in
/// to the app with this Telegram id — the bot never creates one.
/// </summary>
public class StreakCommands
{
    public const string On = "/streak_on";
    public const string Off = "/streak_off";
    public const string Show = "/streak";

    private readonly ApplicationDbContext _dbContext;
    private readonly StreakService _streaks;

    public StreakCommands(ApplicationDbContext dbContext, StreakService streaks)
    {
        _dbContext = dbContext;
        _streaks = streaks;
    }

    /// <summary>The reply, or null when the text is not a streak command — nothing is read for it.</summary>
    public async Task<string?> HandleAsync(long telegramUserId, string? text, DateTime nowUtc)
    {
        // "/streak_on@BotName and more" reads as "/streak_on".
        var command = text?.Split(' ', '\n')[0].Split('@')[0].ToLowerInvariant();

        if (command is not (On or Off or Show))
        {
            return null;
        }

        var userId = await _dbContext.Users
            .Where(u => u.TelegramUserId == telegramUserId && !u.IsBanned)
            .Select(u => (long?)u.Id)
            .FirstOrDefaultAsync();

        if (userId is not { } id)
        {
            return StreakMessages.NoAccount;
        }

        switch (command)
        {
            case On:
                await _streaks.SubscribeAsync(id, nowUtc);
                return StreakMessages.TurnedOn;
            case Off:
                await _streaks.UnsubscribeAsync(id);
                return StreakMessages.TurnedOff;
            default:
                return StreakMessages.Status(await _streaks.GetAsync(id, nowUtc));
        }
    }
}
