using LanguageLab.Application.Services;
using LanguageLab.Application.Streaks;
using LanguageLab.Domain.Entities;
using LanguageLab.Infrastructure.Database;
using Microsoft.EntityFrameworkCore;

namespace LanguageLab.Tests;

public class StreakReminderPlannerTests
{
    private const long UserId = 1;
    private static readonly DateOnly Today = new(2026, 12, 4);

    private static DateTime Utc(int offset, int hour, int minute = 0) =>
        Today.AddDays(offset).ToDateTime(new TimeOnly(hour, minute), DateTimeKind.Utc);

    private static ApplicationDbContext NewContext() =>
        new(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static StreakReminderPlanner Planner(ApplicationDbContext db) =>
        new(db, new StreakService(db), new StreakBatchService(db, new WordSelectionService(db)));

    /// <summary>A subscribed learner with the given days done and, unless told otherwise, one word to learn.</summary>
    private static async Task AddLearnerAsync(
        ApplicationDbContext db, long userId = UserId, string? timeZone = null, string? language = "uk",
        bool withWord = true, bool active = true, bool banned = false, params int[] doneOffsets)
    {
        db.Users.Add(new TelegramUser
        { Id = userId, TelegramUserId = 1000 + userId, TimeZone = timeZone, Language = language, IsBanned = banned });
        db.StreakSubscriptions.Add(new StreakSubscription { UserId = userId, IsActive = active, StartedOn = Today.AddDays(-30) });

        foreach (var offset in doneOffsets)
        {
            db.StreakDays.Add(new StreakDay { UserId = userId, Day = Today.AddDays(offset), Status = StreakDayStatus.Done });
        }

        if (withWord)
        {
            db.Words.Add(TestWords.Pair(userId, $"word{userId}", "слово", ownerId: userId));
            db.UnknownWords.Add(new UnknownWord { UserId = userId, WordPairId = userId });
        }

        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task Reminder_at_20_00_local_when_today_is_open()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db, doneOffsets: [-2, -1]);

        var message = Assert.Single(await Planner(db).PlanAsync(Utc(0, 20)));

        Assert.Equal(new StreakMessage(UserId, 1001, StreakMessageKind.Reminder, Today, 2), message);
    }

    [Fact]
    public async Task No_reminder_before_20_00()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db);

        Assert.Empty(await Planner(db).PlanAsync(Utc(0, 19, 59)));
    }

    [Fact]
    public async Task No_reminder_once_today_is_done()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db, doneOffsets: [0]);

        Assert.Empty(await Planner(db).PlanAsync(Utc(0, 21)));
    }

    [Fact]
    public async Task No_reminder_twice_after_MarkSent()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db);
        var planner = Planner(db);

        await planner.MarkSentAsync(Assert.Single(await planner.PlanAsync(Utc(0, 20))));

        Assert.Empty(await planner.PlanAsync(Utc(0, 20, 1)));
        Assert.Single(await planner.PlanAsync(Utc(1, 20)));
    }

    [Fact]
    public async Task Reminder_time_follows_each_users_zone()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db, userId: 1, timeZone: "Europe/Warsaw");
        await AddLearnerAsync(db, userId: 2);

        var message = Assert.Single(await Planner(db).PlanAsync(Utc(0, 19, 30)));

        Assert.Equal(1, message.UserId);
    }

    [Fact]
    public async Task Nothing_to_learn_pauses_today_instead_of_reminding()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db, withWord: false);
        var planner = Planner(db);

        Assert.Empty(await planner.PlanAsync(Utc(0, 20)));
        Assert.Empty(await planner.PlanAsync(Utc(0, 20, 1)));

        var row = await db.StreakDays.SingleAsync();
        Assert.Equal((Today, StreakDayStatus.Paused), (row.Day, row.Status));
    }

    [Fact]
    public async Task A_user_with_no_language_is_paused_not_reminded()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db, language: null);

        Assert.Empty(await Planner(db).PlanAsync(Utc(0, 20)));
        Assert.Equal(StreakDayStatus.Paused, (await db.StreakDays.SingleAsync()).Status);
    }

    [Fact]
    public async Task Warning_after_midnight_when_yesterday_is_open()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db, doneOffsets: [-2]);

        var message = Assert.Single(await Planner(db).PlanAsync(Utc(0, 0, 5)));

        Assert.Equal(new StreakMessage(UserId, 1001, StreakMessageKind.Warning, Today.AddDays(-1), 1, HoursLeft: 12), message);
    }

    // A bot that was down at midnight warns when it comes back: the hours must be the real ones.
    [Theory]
    [InlineData(9, 10, 3)]
    [InlineData(11, 50, 0)]
    public async Task A_late_warning_states_the_hours_actually_left(int hour, int minute, int left)
    {
        await using var db = NewContext();
        await AddLearnerAsync(db, doneOffsets: [-2]);

        Assert.Equal(left, Assert.Single(await Planner(db).PlanAsync(Utc(0, hour, minute))).HoursLeft);
    }

    [Fact]
    public async Task No_warning_without_a_run()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db);

        Assert.Empty(await Planner(db).PlanAsync(Utc(0, 0, 5)));
        Assert.Empty(db.StreakDays);
    }

    [Fact]
    public async Task No_warning_after_noon()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db, doneOffsets: [-2]);

        Assert.Empty(await Planner(db).PlanAsync(Utc(0, 12)));
    }

    [Fact]
    public async Task No_warning_twice_after_MarkSent()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db, doneOffsets: [-2]);
        var planner = Planner(db);

        await planner.MarkSentAsync(Assert.Single(await planner.PlanAsync(Utc(0, 0, 5))));

        Assert.Empty(await planner.PlanAsync(Utc(0, 0, 6)));
    }

    [Fact]
    public async Task Bot_was_down_all_evening_and_nothing_to_learn_pauses_yesterday()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db, withWord: false, doneOffsets: [-2]);

        Assert.Empty(await Planner(db).PlanAsync(Utc(0, 0, 5)));

        var paused = await db.StreakDays.SingleAsync(d => d.Status == StreakDayStatus.Paused);
        Assert.Equal(Today.AddDays(-1), paused.Day);
    }

    // The reminder went out, so there was something to learn that evening: the day was missed.
    [Fact]
    public async Task A_reminded_day_is_warned_about_even_if_the_words_are_gone()
    {
        await using var db = NewContext();
        await AddLearnerAsync(db, withWord: false, doneOffsets: [-2]);
        (await db.StreakSubscriptions.SingleAsync()).ReminderSentFor = Today.AddDays(-1);
        await db.SaveChangesAsync();

        Assert.Equal(StreakMessageKind.Warning, Assert.Single(await Planner(db).PlanAsync(Utc(0, 0, 5))).Kind);
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(true, true)]
    public async Task Unsubscribed_and_banned_users_get_nothing(bool active, bool banned)
    {
        await using var db = NewContext();
        await AddLearnerAsync(db, active: active, banned: banned);

        Assert.Empty(await Planner(db).PlanAsync(Utc(0, 20)));
        Assert.Empty(db.StreakDays);
    }
}
