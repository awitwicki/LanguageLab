using System.ComponentModel.DataAnnotations.Schema;

namespace LanguageLab.Domain.Entities;

/// <summary>
/// One account's daily streak. Kept after unsubscribing, so the best run survives. The current
/// run is not stored: it is computed from <see cref="StreakDay"/> rows. All dates are calendar
/// days in the learner's own time zone.
/// </summary>
public class StreakSubscription : BaseEntity
{
    public TelegramUser User { get; set; } = null!;
    [ForeignKey(nameof(User))]
    public long UserId { get; set; }

    public bool IsActive { get; set; }

    /// <summary>The day the current subscription began; earlier days never count.</summary>
    public DateOnly StartedOn { get; set; }

    public int BestRun { get; set; }

    /// <summary>The day the evening reminder last went out for, so it goes out once.</summary>
    public DateOnly? ReminderSentFor { get; set; }

    /// <summary>The missed day the midnight warning last went out for.</summary>
    public DateOnly? WarningSentFor { get; set; }
}
