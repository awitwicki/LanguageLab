using LanguageLab.Application.Streaks;
using LanguageLab.Domain.Entities;
using LanguageLab.Infrastructure.Database;
using LanguageLab.TgBot;
using Microsoft.EntityFrameworkCore;

namespace LanguageLab.Tests;

public class StreakCommandsTests
{
    private const long TelegramId = 555;
    private static readonly DateTime Now = new(2026, 12, 4, 15, 0, 0, DateTimeKind.Utc);

    private static async Task<ApplicationDbContext> ArrangeAsync(bool banned = false)
    {
        var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);
        db.Users.Add(new TelegramUser { Id = 1, TelegramUserId = TelegramId, IsBanned = banned });
        await db.SaveChangesAsync();
        return db;
    }

    private static StreakCommands Commands(ApplicationDbContext db) => new(db, new StreakService(db));

    [Theory]
    [InlineData("/streak_on")]
    [InlineData("/STREAK_ON")]
    [InlineData("/streak_on@LanguageLabBot")]
    [InlineData("/streak_on please")]
    public async Task Streak_on_subscribes(string text)
    {
        await using var db = await ArrangeAsync();

        Assert.Equal(StreakMessages.TurnedOn, await Commands(db).HandleAsync(TelegramId, text, Now));
        Assert.True((await db.StreakSubscriptions.SingleAsync()).IsActive);
    }

    [Fact]
    public async Task Streak_off_unsubscribes()
    {
        await using var db = await ArrangeAsync();
        var commands = Commands(db);
        await commands.HandleAsync(TelegramId, "/streak_on", Now);

        Assert.Equal(StreakMessages.TurnedOff, await commands.HandleAsync(TelegramId, "/streak_off", Now));
        Assert.False((await db.StreakSubscriptions.SingleAsync()).IsActive);
    }

    [Fact]
    public async Task Streak_reports_the_run()
    {
        await using var db = await ArrangeAsync();
        var commands = Commands(db);
        await commands.HandleAsync(TelegramId, "/streak_on", Now);
        await new StreakService(db).CreditAsync(1, Now);

        Assert.Equal("🔥 1-day streak. Best: 1. Today is done.", await commands.HandleAsync(TelegramId, "/streak", Now));
    }

    [Theory]
    [InlineData(999, false)]
    [InlineData(TelegramId, true)]
    public async Task Unknown_and_banned_accounts_get_NoAccount(long telegramId, bool banned)
    {
        await using var db = await ArrangeAsync(banned);

        Assert.Equal(StreakMessages.NoAccount, await Commands(db).HandleAsync(telegramId, "/streak_on", Now));
        Assert.Empty(db.StreakSubscriptions);
    }

    [Theory]
    [InlineData("/start")]
    [InlineData("/streaks")]
    [InlineData("hello")]
    [InlineData("streak_on")]
    [InlineData("")]
    [InlineData(null)]
    public async Task Any_other_text_is_not_a_streak_command(string? text)
    {
        await using var db = await ArrangeAsync();

        Assert.Null(await Commands(db).HandleAsync(TelegramId, text, Now));
    }
}
