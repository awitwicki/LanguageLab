using LanguageLab.Application.Services;
using LanguageLab.Application.Streaks;
using LanguageLab.Domain.Entities;
using LanguageLab.Infrastructure.Database;
using LanguageLab.Tests.Fakes;
using LanguageLab.TgBot;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace LanguageLab.Tests;

public class ReminderWorkerTests
{
    private static readonly DateTimeOffset Evening = new(2026, 12, 4, 20, 0, 0, TimeSpan.Zero);

    private sealed class FakeSender(long? failFor = null, Exception? failure = null) : IStreakSender
    {
        public List<StreakMessage> Attempts { get; } = [];

        public Task SendAsync(StreakMessage message, CancellationToken cancellationToken)
        {
            Attempts.Add(message);

            return message.UserId == failFor
                ? Task.FromException(failure ?? new InvalidOperationException("bot was blocked by the user"))
                : Task.CompletedTask;
        }
    }

    private static async Task<ServiceProvider> ArrangeAsync(params long[] userIds)
    {
        var database = Guid.NewGuid().ToString();
        var services = new ServiceCollection();
        services.AddDbContext<ApplicationDbContext>(o => o.UseInMemoryDatabase(database));
        services.AddScoped<WordSelectionService>();
        services.AddScoped<StreakService>();
        services.AddScoped<StreakBatchService>();
        services.AddScoped<StreakReminderPlanner>();
        var provider = services.BuildServiceProvider();

        using var scope = provider.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

        foreach (var id in userIds)
        {
            db.Users.Add(new TelegramUser { Id = id, TelegramUserId = 1000 + id, Language = "uk" });
            db.StreakSubscriptions.Add(new StreakSubscription { UserId = id, IsActive = true, StartedOn = new DateOnly(2026, 12, 1) });
            db.Words.Add(TestWords.Pair(id, $"word{id}", "слово", ownerId: id));
            db.UnknownWords.Add(new UnknownWord { UserId = id, WordPairId = id });
        }

        await db.SaveChangesAsync();
        return provider;
    }

    private static ReminderWorker Worker(ServiceProvider provider, IStreakSender sender, ILogger<ReminderWorker> logger) =>
        new(provider.GetRequiredService<IServiceScopeFactory>(), sender, new ManualTimeProvider(Evening), logger);

    [Fact]
    public async Task Tick_sends_what_is_planned_and_marks_it_sent()
    {
        await using var provider = await ArrangeAsync(1);
        var sender = new FakeSender();
        var worker = Worker(provider, sender, new ListLogger<ReminderWorker>());

        await worker.TickAsync(CancellationToken.None);
        await worker.TickAsync(CancellationToken.None);

        Assert.Equal(StreakMessageKind.Reminder, Assert.Single(sender.Attempts).Kind);
    }

    // A blocked bot throws a request error; a hung connection surfaces as a cancellation nobody
    // asked for. Neither may stop the others or be retried every minute.
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_failed_send_is_still_marked_and_the_next_message_goes_out(bool timeout)
    {
        await using var provider = await ArrangeAsync(1, 2);
        var sender = new FakeSender(failFor: 1, failure: timeout ? new TaskCanceledException("timed out") : null);
        var logger = new ListLogger<ReminderWorker>();
        var worker = Worker(provider, sender, logger);

        await worker.TickAsync(CancellationToken.None);
        await worker.TickAsync(CancellationToken.None);

        Assert.Equal(new long[] { 1, 2 }, sender.Attempts.Select(m => m.UserId).Order());
        Assert.Contains(logger.Entries, e => e.Level == LogLevel.Warning);
    }
}
