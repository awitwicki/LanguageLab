namespace LanguageLab.Domain.Training;

public enum TrainingMode
{
    NewBatch = 0,
    Review = 1,

    /// <summary>The daily streak's batch of new and in-progress words, drawn across books: it has no scope to reopen.</summary>
    Streak = 2
}
