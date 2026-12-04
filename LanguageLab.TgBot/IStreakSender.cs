using LanguageLab.Application.Streaks;

namespace LanguageLab.TgBot;

/// <summary>Delivers one planned reminder or warning.</summary>
public interface IStreakSender
{
    Task SendAsync(StreakMessage message, CancellationToken cancellationToken);
}
