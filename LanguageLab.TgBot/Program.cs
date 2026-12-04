using LanguageLab.Application.Services;
using LanguageLab.Application.Streaks;
using LanguageLab.Infrastructure.Database;
using LanguageLab.TgBot;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Telegram.Bot;

var builder = Host.CreateApplicationBuilder(args);

// Read up front: a missing key fails here, with its name, before anything talks to Telegram.
var options = BotOptions.Read(builder.Configuration);

builder.Services.AddSingleton(options);
builder.Services.AddSingleton<ITelegramBotClient>(new TelegramBotClient(options.BotToken));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddHostedService<BotService>();

// The daily streak. The database is the API's, which also owns its migrations — never run here.
builder.Services.AddDbContext<ApplicationDbContext>(db => db.UseNpgsql(options.ConnectionString));
builder.Services.AddScoped<WordSelectionService>();
builder.Services.AddScoped<StreakService>();
builder.Services.AddScoped<StreakBatchService>();
builder.Services.AddScoped<StreakReminderPlanner>();
builder.Services.AddScoped<StreakCommands>();
builder.Services.AddSingleton<IStreakSender, TelegramStreakSender>();
builder.Services.AddHostedService<ReminderWorker>();

await builder.Build().RunAsync();
