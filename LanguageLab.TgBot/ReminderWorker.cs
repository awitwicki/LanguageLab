using LanguageLab.Application.Streaks;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace LanguageLab.TgBot;

/// <summary>Once a minute, sends whatever <see cref="StreakReminderPlanner"/> says is owed.</summary>
public sealed class ReminderWorker : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);

    private readonly IServiceScopeFactory _scopes;
    private readonly IStreakSender _sender;
    private readonly TimeProvider _time;
    private readonly ILogger<ReminderWorker> _logger;

    public ReminderWorker(
        IServiceScopeFactory scopes, IStreakSender sender, TimeProvider time, ILogger<ReminderWorker> logger)
    {
        _scopes = scopes;
        _sender = sender;
        _time = time;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval, _time);

        do
        {
            try
            {
                await TickAsync(stoppingToken);
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                // The database being down, or its schema behind because the API has not migrated
                // yet, must not stop the bot: the next tick tries again.
                _logger.LogError(exception, "Could not process the streak reminders");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    public async Task TickAsync(CancellationToken cancellationToken)
    {
        await using var scope = _scopes.CreateAsyncScope();
        var planner = scope.ServiceProvider.GetRequiredService<StreakReminderPlanner>();

        foreach (var message in await planner.PlanAsync(_time.GetUtcNow().UtcDateTime))
        {
            try
            {
                await _sender.SendAsync(message, cancellationToken);
            }
            catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
            {
                _logger.LogWarning(exception, "Could not send a streak message to user {UserId}", message.UserId);
            }

            // Marked even when it failed: a learner who blocked the bot is not retried every minute.
            await planner.MarkSentAsync(message);
        }
    }
}
