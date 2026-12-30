using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using LanguageLab.Api;
using LanguageLab.Api.Endpoints;
using LanguageLab.Application.Services;
using LanguageLab.Application.Streaks;
using LanguageLab.Domain.Entities;
using LanguageLab.Domain.Languages;
using LanguageLab.Infrastructure.Database;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace LanguageLab.Tests;

/// <summary>
/// The streak's HTTP surface, over real Kestrel with an in-memory database: routing, sign-in,
/// status codes and the JSON the SPA reads. Authentication is a test scheme — a request is
/// signed in as user 1 unless it asks to be anonymous.
/// </summary>
public class StreakEndpointsTests
{
    private const long UserId = 1;

    private sealed class FakeUser : ICurrentUser, ICurrentUserContext
    {
        public Task<long> GetIdAsync() => Task.FromResult(UserId);

        public CurrentUserContext? Get() => new(UserId, UserRole.User);
    }

    private sealed class FakeLanguage(string? code) : ICurrentLanguage
    {
        public LearnerLanguage? Get() => code == null ? null : LearnerLanguages.Find(code);
    }

    private sealed class TestAuth(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync() =>
            Task.FromResult(Request.Headers.ContainsKey("X-Anonymous")
                ? AuthenticateResult.NoResult()
                : AuthenticateResult.Success(new AuthenticationTicket(
                    new ClaimsPrincipal(new ClaimsIdentity("test")), "test")));
    }

    private sealed class Server(WebApplication app, HttpClient client) : IAsyncDisposable
    {
        public HttpClient Client => client;

        public async Task<T> QueryAsync<T>(Func<ApplicationDbContext, Task<T>> query)
        {
            using var scope = app.Services.CreateScope();
            return await query(scope.ServiceProvider.GetRequiredService<ApplicationDbContext>());
        }

        public async ValueTask DisposeAsync()
        {
            client.Dispose();
            await app.DisposeAsync();
        }
    }

    private static async Task<Server> StartAsync(string? language = "uk", bool withWords = false)
    {
        var database = Guid.NewGuid().ToString();
        var builder = WebApplication.CreateBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddDbContext<ApplicationDbContext>(o => o.UseInMemoryDatabase(database));
        builder.Services.AddScoped<WordSelectionService>();
        builder.Services.AddScoped<TrainingSessionService>();
        builder.Services.AddScoped<StreakService>();
        builder.Services.AddScoped<StreakBatchService>();
        builder.Services.AddScoped<VerbKnowledgeService>();
        builder.Services.AddScoped<VerbSessionService>();
        builder.Services.AddSingleton<FakeUser>();
        builder.Services.AddSingleton<ICurrentUser>(sp => sp.GetRequiredService<FakeUser>());
        builder.Services.AddSingleton<ICurrentUserContext>(sp => sp.GetRequiredService<FakeUser>());
        builder.Services.AddSingleton<ICurrentLanguage>(new FakeLanguage(language));
        builder.Services.ConfigureHttpJsonOptions(o =>
            o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));
        builder.Services.AddAuthentication("test").AddScheme<AuthenticationSchemeOptions, TestAuth>("test", null);
        builder.Services.AddAuthorization();

        var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapStreakEndpoints();
        app.MapIrregularVerbEndpoints();
        await app.StartAsync();

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            db.Users.Add(new TelegramUser { Id = UserId, TelegramUserId = 11 });

            if (withWords)
            {
                var words = Enumerable.Range(1, 6).Select(i => TestWords.Pair(i, $"word{i}", $"переклад{i}")).ToList();
                db.Dictionaries.Add(new Domain.Entities.Dictionary
                { Id = 1, Name = "book", WordsCount = 6, PublicationStatus = PublicationStatus.Published, Words = words });
                db.UnknownWords.AddRange(words.Select(w => new UnknownWord { UserId = UserId, WordPairId = w.Id }));
            }

            await db.SaveChangesAsync();
        }

        var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();

        return new Server(app, new HttpClient { BaseAddress = new Uri(address) });
    }

    private static async Task<JsonElement> GetStreakAsync(Server server) =>
        await server.Client.GetFromJsonAsync<JsonElement>("/api/streak");

    private static Task<HttpResponseMessage> SubscribeAsync(Server server, bool subscribed = true) =>
        server.Client.PutAsJsonAsync("/api/streak/subscription", new { subscribed });

    [Fact]
    public async Task Get_for_a_new_user_reports_not_subscribed()
    {
        await using var server = await StartAsync();

        var streak = await GetStreakAsync(server);

        Assert.False(streak.GetProperty("subscribed").GetBoolean());
        Assert.Equal(0, streak.GetProperty("currentRun").GetInt32());
        Assert.Equal(0, streak.GetProperty("bestRun").GetInt32());
        Assert.False(streak.GetProperty("wordsAvailable").GetBoolean());
    }

    [Fact]
    public async Task Put_subscription_turns_the_streak_on_and_off()
    {
        await using var server = await StartAsync();

        Assert.Equal(HttpStatusCode.NoContent, (await SubscribeAsync(server)).StatusCode);
        Assert.True((await GetStreakAsync(server)).GetProperty("subscribed").GetBoolean());

        Assert.Equal(HttpStatusCode.NoContent, (await SubscribeAsync(server, false)).StatusCode);
        Assert.False((await GetStreakAsync(server)).GetProperty("subscribed").GetBoolean());
    }

    [Fact]
    public async Task Get_serializes_days_as_dates_and_lowercase_statuses()
    {
        await using var server = await StartAsync();
        await SubscribeAsync(server);

        var days = (await GetStreakAsync(server)).GetProperty("days");
        var today = days[days.GetArrayLength() - 1];

        Assert.Equal(14, days.GetArrayLength());
        Assert.Equal(DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd"), today.GetProperty("day").GetString());
        Assert.Equal("open", today.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Post_session_starts_a_streak_batch()
    {
        await using var server = await StartAsync(withWords: true);

        var response = await server.Client.PostAsync("/api/streak/session", null);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var started = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("streak", started.GetProperty("mode").GetString());
        // All six seeded words are new, and nothing is in progress to share the batch with.
        Assert.Equal(6, started.GetProperty("words").GetArrayLength());
        Assert.All(started.GetProperty("words").EnumerateArray(), w => Assert.True(w.GetProperty("isNew").GetBoolean()));
        // The whole exercise travels with the start: every word twice, each question complete.
        var questions = started.GetProperty("questions").EnumerateArray().ToList();
        Assert.Equal(12, questions.Count);
        Assert.All(questions, q =>
        {
            Assert.NotEqual("", q.GetProperty("prompt").GetString());
            Assert.Contains(q.GetProperty("options").EnumerateArray(),
                o => o.GetProperty("wordPairId").GetInt64() == q.GetProperty("wordPairId").GetInt64());
        });
    }

    [Theory]
    [InlineData("uk", false)]
    [InlineData(null, true)]
    public async Task Post_session_with_nothing_to_start_is_204(string? language, bool withWords)
    {
        await using var server = await StartAsync(language, withWords);

        Assert.Equal(HttpStatusCode.NoContent, (await server.Client.PostAsync("/api/streak/session", null)).StatusCode);
    }

    [Theory]
    [InlineData("GET", "/api/streak")]
    [InlineData("PUT", "/api/streak/subscription")]
    [InlineData("POST", "/api/streak/session")]
    [InlineData("POST", "/api/irregular-verbs/rounds/finished")]
    public async Task Every_streak_endpoint_requires_sign_in(string method, string path)
    {
        await using var server = await StartAsync();
        var request = new HttpRequestMessage(new HttpMethod(method), path);
        request.Headers.Add("X-Anonymous", "1");

        Assert.Equal(HttpStatusCode.Unauthorized, (await server.Client.SendAsync(request)).StatusCode);
    }

    [Fact]
    public async Task Rounds_finished_credits_the_streak()
    {
        await using var server = await StartAsync();
        await SubscribeAsync(server);

        var response = await server.Client.PostAsync("/api/irregular-verbs/rounds/finished", null);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(1, await server.QueryAsync(db => db.StreakDays.CountAsync()));
    }

    [Fact]
    public async Task Rounds_finished_is_404_for_a_non_ukrainian_learner()
    {
        await using var server = await StartAsync("pl");
        await SubscribeAsync(server);

        var response = await server.Client.PostAsync("/api/irregular-verbs/rounds/finished", null);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(0, await server.QueryAsync(db => db.StreakDays.CountAsync()));
    }
}
