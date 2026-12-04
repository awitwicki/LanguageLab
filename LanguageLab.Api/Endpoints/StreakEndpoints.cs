using LanguageLab.Application.Services;
using LanguageLab.Application.Streaks;
using LanguageLab.Infrastructure.Database;

namespace LanguageLab.Api.Endpoints;

/// <summary>The streak as the SPA shows it, plus which exercises it could start right now.</summary>
public sealed record StreakResponse(
    bool Subscribed,
    int CurrentRun,
    int BestRun,
    DateTime? YesterdayOpenUntilUtc,
    IReadOnlyList<StreakDayEntry> Days,
    bool WordsAvailable,
    bool VerbsAvailable);

public sealed record StreakSubscriptionRequest(bool Subscribed);

public static class StreakEndpoints
{
    public static void MapStreakEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/streak").RequireAuthorization();

        group.MapGet("", async (
            StreakService streaks, StreakBatchService batch,
            ICurrentUserContext currentUser, ICurrentLanguage currentLanguage) =>
        {
            var (userId, _) = currentUser.Require();
            var language = currentLanguage.Get();
            var now = DateTime.UtcNow;
            var view = await streaks.GetAsync(userId, now);

            return Results.Ok(new StreakResponse(
                view.Subscribed, view.CurrentRun, view.BestRun, view.YesterdayOpenUntilUtc, view.Days,
                await batch.HasWordsToLearnAsync(userId, language?.Code, now),
                IrregularVerbEndpoints.IsAvailableFor(language)));
        });

        group.MapPut("/subscription", async (
            StreakSubscriptionRequest request, StreakService streaks, ICurrentUserContext currentUser) =>
        {
            var (userId, _) = currentUser.Require();

            if (!request.Subscribed)
            {
                await streaks.UnsubscribeAsync(userId);
                return Results.NoContent();
            }

            return await streaks.SubscribeAsync(userId, DateTime.UtcNow) ? Results.NoContent() : Results.Unauthorized();
        });

        group.MapPost("/session", async (
            TrainingSessionService sessions, ApplicationDbContext db,
            ICurrentUserContext currentUser, ICurrentLanguage currentLanguage) =>
        {
            var language = currentLanguage.Get();
            var training = language == null
                ? null
                : await sessions.StartStreakAsync(currentUser.Require().Id, language.Code, DateTime.UtcNow);

            return training == null
                ? Results.NoContent()
                : Results.Created($"/api/training/{training.Id}", await TrainingEndpoints.StartedAsync(sessions, db, training));
        });
    }
}
