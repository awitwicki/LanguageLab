using LanguageLab.Application.Streaks;
using LanguageLab.Domain.Entities;
using LanguageLab.Infrastructure.Database;
using Microsoft.EntityFrameworkCore;

namespace LanguageLab.Tests;

public class StreakServiceTests
{
    private const long UserId = 1;
    private const string Warsaw = "Europe/Warsaw";
    private static readonly DateOnly Today = new(2026, 12, 4);

    /// <summary>Warsaw is UTC+1 in December, so the given local hour of Today + offset, in UTC.</summary>
    private static DateTime At(int offset, int hour) =>
        Today.AddDays(offset).ToDateTime(new TimeOnly(hour, 0), DateTimeKind.Utc).AddHours(-1);

    private static async Task<ApplicationDbContext> ArrangeAsync(string? timeZone = Warsaw)
    {
        var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

        db.Users.Add(new TelegramUser { Id = UserId, TelegramUserId = 1111111111, TimeZone = timeZone });
        await db.SaveChangesAsync();

        return db;
    }

    /// <summary>An active subscription that started long ago, with the given days done.</summary>
    private static async Task SeedAsync(ApplicationDbContext db, int startedOffset = -30, params int[] doneOffsets)
    {
        db.StreakSubscriptions.Add(new StreakSubscription
        {
            UserId = UserId, IsActive = true, StartedOn = Today.AddDays(startedOffset)
        });

        foreach (var offset in doneOffsets)
        {
            db.StreakDays.Add(new StreakDay { UserId = UserId, Day = Today.AddDays(offset), Status = StreakDayStatus.Done });
        }

        await db.SaveChangesAsync();
    }

    private static Task<List<DateOnly>> RecordedAsync(ApplicationDbContext db) =>
        db.StreakDays.Select(d => d.Day).OrderBy(d => d).ToListAsync();

    [Fact]
    public async Task Subscribe_starts_today_and_is_idempotent()
    {
        await using var db = await ArrangeAsync();
        var service = new StreakService(db);

        Assert.True(await service.SubscribeAsync(UserId, At(0, 9)));
        Assert.True(await service.SubscribeAsync(UserId, At(1, 9)));

        var subscription = await db.StreakSubscriptions.SingleAsync();
        Assert.True(subscription.IsActive);
        Assert.Equal(Today, subscription.StartedOn);
    }

    [Fact]
    public async Task Subscribe_for_a_missing_user_returns_false()
    {
        await using var db = await ArrangeAsync();

        Assert.False(await new StreakService(db).SubscribeAsync(99, At(0, 9)));
        Assert.Empty(db.StreakSubscriptions);
    }

    [Fact]
    public async Task Credit_without_a_subscription_writes_nothing()
    {
        await using var db = await ArrangeAsync();

        await new StreakService(db).CreditAsync(UserId, At(0, 15));

        Assert.Empty(db.StreakDays);
    }

    [Fact]
    public async Task Credit_marks_today_done_and_twice_is_one_row()
    {
        await using var db = await ArrangeAsync();
        var service = new StreakService(db);
        await SeedAsync(db);

        await service.CreditAsync(UserId, At(0, 15));
        await service.CreditAsync(UserId, At(0, 16));

        Assert.Equal([Today], await RecordedAsync(db));
        Assert.Equal(1, (await service.GetAsync(UserId, At(0, 17))).CurrentRun);
    }

    [Fact]
    public async Task Credit_before_noon_closes_an_open_yesterday_only()
    {
        await using var db = await ArrangeAsync();
        var service = new StreakService(db);
        await SeedAsync(db, -30, -2);

        await service.CreditAsync(UserId, At(0, 10));

        Assert.Equal([Today.AddDays(-2), Today.AddDays(-1)], await RecordedAsync(db));
        var view = await service.GetAsync(UserId, At(0, 10));
        Assert.Equal(2, view.CurrentRun);
        Assert.Equal(StreakDayView.Open, view.Days[^1].Status);
    }

    [Fact]
    public async Task Credit_after_noon_goes_to_today_and_the_run_restarts()
    {
        await using var db = await ArrangeAsync();
        var service = new StreakService(db);
        await SeedAsync(db, -30, -2);

        await service.CreditAsync(UserId, At(0, 13));

        Assert.Equal([Today.AddDays(-2), Today], await RecordedAsync(db));
        var view = await service.GetAsync(UserId, At(0, 13));
        Assert.Equal(1, view.CurrentRun);
        Assert.Equal(StreakDayView.Missed, view.Days[^2].Status);
    }

    [Fact]
    public async Task Credit_with_no_run_to_save_goes_to_today()
    {
        await using var db = await ArrangeAsync();
        await SeedAsync(db);

        await new StreakService(db).CreditAsync(UserId, At(0, 9));

        Assert.Equal([Today], await RecordedAsync(db));
    }

    [Fact]
    public async Task Credit_turns_a_paused_day_done()
    {
        await using var db = await ArrangeAsync();
        await SeedAsync(db);
        db.StreakDays.Add(new StreakDay { UserId = UserId, Day = Today, Status = StreakDayStatus.Paused });
        await db.SaveChangesAsync();

        await new StreakService(db).CreditAsync(UserId, At(0, 21));

        Assert.Equal(StreakDayStatus.Done, (await db.StreakDays.SingleAsync()).Status);
    }

    [Fact]
    public async Task Credit_raises_best_run_and_never_lowers_it()
    {
        await using var db = await ArrangeAsync();
        var service = new StreakService(db);
        await SeedAsync(db, -30, -2, -1);

        await service.CreditAsync(UserId, At(0, 15));
        Assert.Equal(3, (await db.StreakSubscriptions.SingleAsync()).BestRun);

        // Two days missed: a new run of one.
        await service.CreditAsync(UserId, At(3, 15));
        Assert.Equal(3, (await db.StreakSubscriptions.SingleAsync()).BestRun);
    }

    [Fact]
    public async Task Resubscribe_starts_from_zero_and_keeps_the_best()
    {
        await using var db = await ArrangeAsync();
        var service = new StreakService(db);
        await SeedAsync(db, -30, -5, -4, -3, -2, -1);
        var seeded = await db.StreakSubscriptions.SingleAsync();
        seeded.BestRun = 5;
        seeded.ReminderSentFor = Today.AddDays(-1);
        seeded.WarningSentFor = Today.AddDays(-2);
        await db.SaveChangesAsync();

        await service.UnsubscribeAsync(UserId);
        await service.SubscribeAsync(UserId, At(0, 15));
        var view = await service.GetAsync(UserId, At(0, 15));

        Assert.Equal(0, view.CurrentRun);
        Assert.Equal(5, view.BestRun);
        Assert.Equal(StreakDayView.None, view.Days[^2].Status);
        Assert.Equal(StreakDayView.Open, view.Days[^1].Status);
        var subscription = await db.StreakSubscriptions.SingleAsync();
        Assert.Null(subscription.ReminderSentFor);
        Assert.Null(subscription.WarningSentFor);
    }

    [Fact]
    public async Task Get_reports_when_the_open_yesterday_closes()
    {
        await using var db = await ArrangeAsync();
        var service = new StreakService(db);
        await SeedAsync(db, -30, -2);

        var morning = await service.GetAsync(UserId, At(0, 9));
        var afternoon = await service.GetAsync(UserId, At(0, 13));

        Assert.Equal(StreakClock.GraceEndUtc(Today.AddDays(-1), Warsaw), morning.YesterdayOpenUntilUtc);
        Assert.Equal(StreakDayView.Open, morning.Days[^2].Status);
        Assert.Null(afternoon.YesterdayOpenUntilUtc);
    }

    [Fact]
    public async Task Get_returns_fourteen_days_oldest_first()
    {
        await using var db = await ArrangeAsync();
        await SeedAsync(db);

        var view = await new StreakService(db).GetAsync(UserId, At(0, 15));

        Assert.Equal(StreakService.DaysShown, view.Days.Count);
        Assert.Equal(Today.AddDays(-13), view.Days[0].Day);
        Assert.Equal(Today, view.Days[^1].Day);
    }

    [Theory]
    [InlineData(Warsaw, 4)]
    [InlineData(null, 3)]
    public async Task Get_uses_the_users_zone_for_today(string? zone, int day)
    {
        await using var db = await ArrangeAsync(zone);

        var view = await new StreakService(db).GetAsync(UserId, new DateTime(2026, 12, 3, 23, 30, 0, DateTimeKind.Utc));

        Assert.Equal(new DateOnly(2026, 12, day), view.Days[^1].Day);
    }

    [Fact]
    public async Task Get_for_someone_never_subscribed()
    {
        await using var db = await ArrangeAsync();

        var view = await new StreakService(db).GetAsync(UserId, At(0, 15));

        Assert.False(view.Subscribed);
        Assert.Equal(0, view.CurrentRun);
        Assert.Equal(0, view.BestRun);
        Assert.All(view.Days, d => Assert.Equal(StreakDayView.None, d.Status));
    }
}
