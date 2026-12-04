namespace LanguageLab.Domain.Entities;

/// <summary>What a calendar day counts as in a streak. A missed day has no row at all.</summary>
public enum StreakDayStatus
{
    Done = 0,

    /// <summary>There was nothing to learn: the day neither extends the run nor breaks it.</summary>
    Paused = 1
}
