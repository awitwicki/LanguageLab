using System.ComponentModel.DataAnnotations.Schema;

namespace LanguageLab.Domain.Entities;

/// <summary>One calendar day, in the learner's time zone, that was completed or paused.</summary>
public class StreakDay : BaseEntity
{
    public TelegramUser User { get; set; } = null!;
    [ForeignKey(nameof(User))]
    public long UserId { get; set; }

    public DateOnly Day { get; set; }

    public StreakDayStatus Status { get; set; }
}
