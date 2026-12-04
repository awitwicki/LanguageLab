using System.Text.Json;
using System.Text.Json.Serialization;
using LanguageLab.Api;
using LanguageLab.Api.Auth;
using LanguageLab.Api.Endpoints;
using LanguageLab.Application.Books;
using LanguageLab.Application.Import;
using LanguageLab.Application.Lexicon;
using LanguageLab.Application.Services;
using LanguageLab.Application.Streaks;
using LanguageLab.Application.Translation;
using LanguageLab.Application.Translation.Llm;
using LanguageLab.Application.Translation.Queue;
using LanguageLab.Infrastructure.Database;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

// The session cookie is encrypted with these keys. Left at the default they live inside the
// container and are regenerated on every redeploy, which silently invalidates every cookie
// issued before it — everybody is signed out. The fixed application name keeps the keys
// readable whatever path the app is deployed to.
builder.Services.AddDataProtection()
    .SetApplicationName("LanguageLab")
    .PersistKeysToDbContext<ApplicationDbContext>();

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ClaimsCurrentUser>();
builder.Services.AddScoped<ICurrentUser>(sp => sp.GetRequiredService<ClaimsCurrentUser>());
builder.Services.AddScoped<ICurrentUserContext>(sp => sp.GetRequiredService<ClaimsCurrentUser>());
builder.Services.AddScoped<ICurrentLanguage, HttpCurrentLanguage>();
builder.Services.AddScoped<UserLoginService>();

var telegram = new TelegramLoginOptions(
    builder.Configuration["Telegram:ClientId"] ?? string.Empty,
    builder.Configuration["Telegram:ClientSecret"] ?? string.Empty);

// Outside Development, Telegram is the only way in, so missing credentials are fatal:
// failing at startup beats failing at someone's first login. Development has DevLogin as a
// second way in, so there it is a warning — a local run should not need @BotFather secrets.
if (!telegram.IsConfigured)
{
    const string problem =
        "Telegram:ClientId and Telegram:ClientSecret are not set (Telegram__ClientId / " +
        "Telegram__ClientSecret in Docker). Get them from @BotFather → your bot → Login Widget.";

    if (!builder.Environment.IsDevelopment())
    {
        throw new InvalidOperationException(problem);
    }

    // The logging pipeline is not built yet at this point in startup.
    Console.WriteLine($"warn: {problem} Telegram sign-in is disabled; use the local dev sign-in.");
}

builder.Services.AddSingleton(telegram);

var webApp = new TelegramWebAppOptions(builder.Configuration["Telegram:BotToken"] ?? string.Empty);

// The same rule as the OIDC credentials above: outside Development a Mini App sign-in that
// cannot work is a deployment mistake to fail on now, not at somebody's first open.
if (!webApp.IsConfigured)
{
    const string problem =
        "Telegram:BotToken is not set (Telegram__BotToken in Docker). It is the bot's token " +
        "from @BotFather, and the Mini App sign-in validates Telegram's launch parameters with it.";

    if (!builder.Environment.IsDevelopment())
    {
        throw new InvalidOperationException(problem);
    }

    Console.WriteLine($"warn: {problem} Signing in from inside Telegram is disabled.");
}

builder.Services.AddSingleton(webApp);
builder.Services.AddSingleton<ServerSideStateFormat>();

var authentication = builder.Services
    .AddAuthentication(options =>
    {
        // Only DefaultScheme is set: an unauthenticated request to a RequireAuthorization
        // endpoint must fall back to the cookie handler and get a 401, not a redirect to
        // Telegram. /api/auth/telegram/start names the Telegram scheme explicitly instead.
        options.DefaultScheme = PrincipalFactory.Scheme;
    })
    .AddCookie(options =>
    {
        options.Cookie.Name = SessionCookie.NameFor(builder.Environment.IsDevelopment());
        options.Cookie.HttpOnly = true;

        // Lax is required, not merely chosen: the OIDC callback arrives as a cross-site
        // redirect, and Strict would withhold the cookie on it.
        options.Cookie.SameSite = SameSiteMode.Lax;

        options.Cookie.SecurePolicy = builder.Environment.IsDevelopment()
            ? CookieSecurePolicy.SameAsRequest
            : CookieSecurePolicy.Always;

        options.ExpireTimeSpan = TimeSpan.FromDays(30);
        options.SlidingExpiration = true;

        // Without IsPersistent the cookie is issued with no Expires at all — a browser-session
        // cookie that dies with the tab or the app, so ExpireTimeSpan above never comes into
        // play. Set here, it covers every sign-in: the OIDC callback, the Mini App and dev-login.
        options.Events.OnSigningIn = context =>
        {
            context.Properties.IsPersistent = true;
            return Task.CompletedTask;
        };

        // This is an API, not a server-rendered site: answer with status codes instead of
        // redirecting to a login page that does not exist on the server.
        options.Events.OnRedirectToLogin = context =>
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };

        options.Events.OnRedirectToAccessDenied = context =>
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        };

        options.Events.OnValidatePrincipal = SessionValidator.ValidateAsync;
    });

// Registering this handler without credentials is not merely useless, it breaks the whole
// app: AuthenticationMiddleware initialises every remote scheme on every request so that it
// can claim its callback path, and OpenIdConnectOptions.Validate() throws on an empty
// ClientId — turning each request into a 500. Absent credentials mean absent handler, and
// /api/auth/telegram/start answers 503 instead of challenging a scheme that is not there.
if (telegram.IsConfigured)
{
    authentication.AddOpenIdConnect(TelegramAuth.Scheme, options =>
    {
        options.Authority = "https://oauth.telegram.org";
        options.ClientId = telegram.ClientId;
        options.ClientSecret = telegram.ClientSecret;
        options.ResponseType = OpenIdConnectResponseType.Code;

        // The handler defaults to form_post, which makes the callback a cross-site POST —
        // and a cookie with an explicit SameSite=Lax is not sent on one, so the correlation
        // and nonce cookies below would never arrive. A query-mode callback is a top-level
        // GET, which Lax does allow.
        options.ResponseMode = OpenIdConnectResponseMode.Query;
        options.UsePkce = true;
        options.CallbackPath = "/api/auth/telegram/callback";

        // The handshake's only job is to produce a principal for the cookie scheme.
        options.SignInScheme = PrincipalFactory.Scheme;
        options.SaveTokens = false;
        options.GetClaimsFromUserInfoEndpoint = false;

        // Keep Telegram's claim names as sent. Without this the framework renames them to
        // the long ClaimTypes URIs and TelegramAuth.ReadIdentity finds nothing.
        options.MapInboundClaims = false;

        options.Scope.Clear();
        options.Scope.Add("openid");
        options.Scope.Add("profile");

        // The handler's defaults for these are SameSite=None, which browsers only accept on
        // Secure cookies — that breaks the whole flow on http://localhost.
        options.CorrelationCookie.SameSite = SameSiteMode.Lax;
        options.NonceCookie.SameSite = SameSiteMode.Lax;

        if (builder.Environment.IsDevelopment())
        {
            options.CorrelationCookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
            options.NonceCookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
        }

        options.Events.OnTokenValidated = TelegramAuth.OnTokenValidatedAsync;
        options.Events.OnRemoteFailure = TelegramAuth.OnRemoteFailureAsync;
    });

    // Telegram rejects a `state` longer than 256 characters, and the handler's default format
    // packs the whole AuthenticationProperties into ~410 — see ServerSideStateFormat. It is wired
    // up out here rather than inside AddOpenIdConnect so the store comes from DI as a singleton:
    // an options reload rebuilds the options object, and that must not drop handshakes in flight.
    builder.Services.AddOptions<OpenIdConnectOptions>(TelegramAuth.Scheme)
        .Configure<ServerSideStateFormat>((options, state) => options.StateDataFormat = state);
}

builder.Services.AddAuthorization(AuthPolicies.Configure);
builder.Services.AddRateLimiter(UserRateLimits.Configure);

builder.Services.AddScoped<BookImportService>();
builder.Services.AddScoped<WordSortingService>();
builder.Services.AddScoped<WordSelectionService>();
builder.Services.AddScoped<TrainingSessionService>();
builder.Services.AddScoped<StreakService>();
builder.Services.AddScoped<StreakBatchService>();
builder.Services.AddScoped<DictionaryStatsService>();
builder.Services.AddScoped<LearningProgressService>();
builder.Services.AddScoped<DictionaryAccessService>();
builder.Services.AddScoped<ChapterStatsService>();
builder.Services.AddScoped<StarredChapterService>();
builder.Services.AddScoped<RecentActivityService>();
builder.Services.AddScoped<AdminUserService>();
builder.Services.AddScoped<AccountService>();
builder.Services.AddScoped<VerbKnowledgeService>();
builder.Services.AddScoped<VerbSessionService>();
builder.Services.AddScoped<PronunciationProgressService>();
builder.Services.AddScoped<DictionaryDeletionService>();
builder.Services.AddScoped<DictionaryPublicationService>();

// The language model behind translation, picked by Translation:Provider (Gemini by default).
// Without that provider's key the app still starts and LlmStartupCheck logs a warning.
builder.Services.AddLlmClient(builder.Configuration);

// The single-word ITranslator and the background queue's IWordBatchTranslator, both on ILlmClient.
builder.Services.AddWordTranslation();
// The reader's sentence translation, on ILlmClient too.
builder.Services.AddSentenceTranslation();
builder.Services.AddScoped<TranslationService>();
// One uncached translation per user every 10 s and 300 a day — sentences and word-lookup misses alike. Its
// TimeProvider comes from AddTranslationQueue below.
builder.Services.AddSingleton<UncachedTranslationLimiter>();
// A dictionary's missing translations, filled in the background per learner language.
builder.Services.AddTranslationQueue();
builder.Services.AddScoped<PersonalDictionaryService>();
builder.Services.AddScoped<ReaderBookService>();
builder.Services.AddScoped<ReaderWordStatusService>();
builder.Services.AddScoped<ReaderWordService>();
builder.Services.AddEnglishLexicon();

// The C2 book parsers behind the server-side import, and the pipeline that drives them.
builder.Services.AddBookParser();
builder.Services.AddSingleton<ImportQuota>();
builder.Services.AddScoped<BookFileImportService>();

// SortStatus travels as a string ("known"), not a number: the JSON should be readable by eye.
// CamelCase is mandatory: without a naming policy serialization would produce "Known",
// while the client is typed against 'known' | 'unknown' | 'excluded'.
builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));

// Every JSON body this API takes is a few kilobytes; the two that are not set their own limit
// (book import 16 MB, bulk personal words 1 MB). A small default keeps an anonymous request —
// the Mini App sign-in — from making the server hold tens of megabytes.
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 256L * 1024);

var app = builder.Build();

// The web app owns the schema: MigrateAsync was removed from the bot so that two
// entry points never try to migrate the same database at once.
await using (var scope = app.Services.CreateAsyncScope())
{
    var dbContext = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    await dbContext.Database.MigrateAsync();
}

// l.kodzuverse.com terminates TLS at a reverse proxy. Without this the app thinks every
// request is plain http, refuses to issue the Secure cookie, and builds an http redirect_uri
// that will not match the registered Allowed URL.
var forwardedHeaders = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto,
};

// KnownIPNetworks and KnownProxies default to loopback only, and a header from anywhere else
// is dropped in silence. kodzuverse_network is created outside this compose file
// (external: true) and this container publishes no port, so the proxy reaching it is always
// a sibling container at some bridge address — never loopback. Clearing both trusts anything
// on that Docker network to set these headers, which is acceptable only because nothing can
// reach this container except over that one internal network. Narrow this to the proxy's
// subnet if anything less trusted ever joins kodzuverse_network.
forwardedHeaders.KnownIPNetworks.Clear();
forwardedHeaders.KnownProxies.Clear();

// Proxy__KnownNetworks="172.18.0.0/16" (several separated by ';') narrows that trust to the
// proxy's subnet; unset keeps the whole-network trust described above.
foreach (var network in (builder.Configuration["Proxy:KnownNetworks"] ?? "")
             .Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
{
    forwardedHeaders.KnownIPNetworks.Add(System.Net.IPNetwork.Parse(network));
}

app.UseForwardedHeaders(forwardedHeaders);

if (!app.Environment.IsDevelopment())
{
    // Sent only over https (as the forwarded proto above says), so a local http run is unaffected.
    app.UseHsts();
}

app.UseSecurityHeaders();

// After the forwarded headers, so the Origin fallback compares against the real scheme; before
// authentication, so a refused request never reaches a handler.
app.UseSameOriginGuard();

app.UseSpaFiles();

app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.UseLanguageNotSet();

app.MapAuthEndpoints();
app.MapLanguageEndpoints();
app.MapDictionaryEndpoints();
app.MapChapterEndpoints();
app.MapHomeEndpoints();
app.MapSortingEndpoints();
app.MapTrainingEndpoints();
app.MapStreakEndpoints();
app.MapAdminEndpoints();
app.MapIrregularVerbEndpoints();
app.MapGrammarEndpoints();
app.MapPronunciationEndpoints();
app.MapTranslationEndpoints();
app.MapReaderEndpoints();

app.MapSpaFallback();

app.Run();
