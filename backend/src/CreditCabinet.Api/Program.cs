using System.Security.Claims;
using CreditCabinet.Api.Auth;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Contracts;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Endpoints;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Integrations.Http;
using CreditCabinet.Api.Integrations.Stubs;
using CreditCabinet.Api.Services;
using CreditCabinet.Domain;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);
var cfg = builder.Configuration;
var services = builder.Services;

// ---------- Конфигурация ----------

var database = cfg.GetSection("Database").Get<DatabaseOptions>() ?? new();
var auth = cfg.GetSection("Auth").Get<AuthOptions>() ?? new();
var integrations = cfg.GetSection("Integrations").Get<IntegrationsOptions>() ?? new();
var extraction = cfg.GetSection("DocumentExtraction").Get<DocumentExtractionOptions>() ?? new();
var products = cfg.GetSection("LoanProducts").Get<List<LoanProductOptions>>() ?? [];

if (builder.Environment.IsProduction() && auth.JwtKey == AuthOptions.DefaultKey)
    throw new InvalidOperationException("В Production задайте свой ключ подписи токенов: Auth__JwtKey.");
if (auth.JwtKey.Length < 32)
    throw new InvalidOperationException("Auth:JwtKey должен быть не короче 32 символов.");
if (products.Count == 0)
    throw new InvalidOperationException("Не задан ни один продукт (раздел LoanProducts).");
foreach (var p in products)
{
    if (p.MinAmount <= 0 || p.MinAmount > p.MaxAmount || p.MinTerm <= 0 || p.MinTerm > p.MaxTerm || p.Rate <= 0 || p.Purposes.Count == 0)
        throw new InvalidOperationException($"Продукт «{p.Id}» задан некорректно: проверьте лимиты, сроки, ставку и цели.");
}

services.Configure<DatabaseOptions>(cfg.GetSection("Database"));
services.Configure<AuthOptions>(cfg.GetSection("Auth"));
services.Configure<IntegrationsOptions>(cfg.GetSection("Integrations"));
services.AddOptions<DocumentExtractionOptions>().Bind(cfg.GetSection("DocumentExtraction"))
    .Validate(o => o.Mode is "Disabled" or "Http", "DocumentExtraction:Mode должен быть Disabled или Http.")
    .Validate(o => o.TimeoutSeconds is >= 1 and <= 300, "DocumentExtraction:TimeoutSeconds должен быть от 1 до 300.")
    .Validate(o => o.Mode == "Disabled" || Uri.TryCreate(o.BaseUrl, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https",
        "DocumentExtraction:BaseUrl должен быть HTTP(S)-адресом обработчика документов.")
    .ValidateOnStart();
services.Configure<StorageOptions>(cfg.GetSection("Storage"));
services.Configure<SimulatorOptions>(cfg.GetSection("Simulator"));
services.Configure<DemoOptions>(cfg.GetSection("Demo"));
services.Configure<PipelineOptions>(cfg.GetSection("Pipeline"));
services.AddOptions<DecisionRules>().Bind(cfg.GetSection("Decision"))
    .Validate(r => r.LowScoreBelow < r.MediumScoreMin && r.MediumScoreMin < r.HighScoreMin && r.HighScoreMin <= 100 && r.LowScoreBelow > 0,
        "Decision: должно выполняться 0 < LowScoreBelow < MediumScoreMin < HighScoreMin ≤ 100.")
    .Validate(r => r.MaxDebtLoad is > 0 and <= 1 && r.MaxAmountToRevenue > 0, "Decision: MaxDebtLoad в (0; 1], MaxAmountToRevenue > 0.")
    .ValidateOnStart();

services.AddSingleton(TimeProvider.System);
services.AddSingleton(products);
services.AddSingleton(new LoanCatalog(products.Select(p => p.ToProduct())));

// ---------- База данных ----------

if (database.Provider.Equals("Postgres", StringComparison.OrdinalIgnoreCase))
    services.AddDbContext<AppDbContext>(o => o.UseNpgsql(database.ConnectionString));
else
{
    EnsureSqliteDirectory(database.ConnectionString);
    services.AddDbContext<AppDbContext>(o => o.UseSqlite(database.ConnectionString));
}

// ---------- Авторизация ----------

services.AddSingleton<TokenService>();
services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidIssuer = auth.Issuer,
        ValidateAudience = false,
        ValidateLifetime = true,
        IssuerSigningKey = TokenService.KeyOf(auth),
        RoleClaimType = ClaimTypes.Role,
        NameClaimType = ClaimTypes.Name,
        ClockSkew = TimeSpan.FromMinutes(1),
    };
    o.Events = new JwtBearerEvents
    {
        OnChallenge = ctx =>
        {
            ctx.HandleResponse();
            ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return ctx.Response.WriteAsJsonAsync(new ErrorResponse("unauthorized", "Войдите в систему."));
        },
        OnForbidden = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return ctx.Response.WriteAsJsonAsync(new ErrorResponse("forbidden", "Это действие недоступно для вашей роли."));
        },
    };
});
services.AddAuthorizationBuilder()
    .AddPolicy(ApiEndpoints.ClientPolicy, p => p.RequireRole(Roles.Client))
    .AddPolicy(ApiEndpoints.AnalystPolicy, p => p.RequireRole(Roles.BankAnalyst))
    .AddPolicy(ApiEndpoints.AnyPolicy, p => p.RequireAuthenticatedUser());

var cors = cfg.GetSection("Cors").Get<CorsOptions>() ?? new();
services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins([.. cors.Origins]).AllowAnyHeader().AllowAnyMethod()));

// ---------- Интеграции: заглушки или настоящие ML-сервисы ----------

if (integrations.Mode.Equals("Http", StringComparison.OrdinalIgnoreCase))
{
    services.AddHttpClient<MlServicesHttpClient>(c =>
    {
        c.BaseAddress = new Uri(integrations.Services.BaseUrl);
        c.Timeout = TimeSpan.FromSeconds(integrations.Services.TimeoutSeconds);
    });
    services.AddTransient<IRegistryClient>(sp => sp.GetRequiredService<MlServicesHttpClient>());
    services.AddTransient<ICreditBureauClient>(sp => sp.GetRequiredService<MlServicesHttpClient>());
    services.AddTransient<IProductRecommender>(sp => sp.GetRequiredService<MlServicesHttpClient>());
    services.AddHttpClient<ScoringHttpClient>(c =>
    {
        c.BaseAddress = new Uri(integrations.Scoring.BaseUrl);
        c.Timeout = TimeSpan.FromSeconds(integrations.Scoring.TimeoutSeconds);
    });
    services.AddTransient<IScoringClient>(sp => sp.GetRequiredService<ScoringHttpClient>());
}
else
{
    services.AddSingleton<StubMlServices>();
    services.AddSingleton<IRegistryClient>(sp => sp.GetRequiredService<StubMlServices>());
    services.AddSingleton<ICreditBureauClient>(sp => sp.GetRequiredService<StubMlServices>());
    services.AddSingleton<IProductRecommender>(sp => sp.GetRequiredService<StubMlServices>());
    services.AddSingleton<IScoringClient, StubScoringClient>();
}

if (integrations.Assistant.Mode.Equals("Http", StringComparison.OrdinalIgnoreCase))
{
    services.AddHttpClient<AssistantHttpClient>(c =>
    {
        c.BaseAddress = new Uri(integrations.Assistant.BaseUrl);
        c.Timeout = TimeSpan.FromSeconds(integrations.Assistant.TimeoutSeconds);
    });
    services.AddTransient<IAnalystAssistant>(sp => sp.GetRequiredService<AssistantHttpClient>());
}
else services.AddSingleton<IAnalystAssistant, DisabledAssistant>();

if (extraction.Mode == "Http")
{
    services.AddHttpClient<StatementExtractionHttpClient>(c =>
    {
        c.BaseAddress = new Uri(extraction.BaseUrl);
        c.Timeout = TimeSpan.FromSeconds(extraction.TimeoutSeconds);
    });
    services.AddTransient<IStatementExtractor>(sp => new FormatAwareStatementExtractor(sp.GetRequiredService<StatementExtractionHttpClient>()));
}
else services.AddSingleton<IStatementExtractor>(new FormatAwareStatementExtractor(new DisabledStatementExtractor()));

// ---------- Сервисы приложения ----------

services.AddScoped<ApplicationPipeline>();
services.AddScoped<ApplicationService>();
services.AddScoped<AiDraftService>();
services.AddScoped<AnalystSimulator>();
services.AddScoped<InsightsService>();
services.AddScoped<FileService>();
services.AddScoped<BackgroundJobs>();
services.AddScoped<SyntheticApplicants>();
services.AddScoped<DatabaseInitializer>();
services.AddHostedService<PipelineWorker>();

services.AddExceptionHandler<ApiExceptionHandler>();
services.AddProblemDetails();
services.AddOpenApi();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
    await scope.ServiceProvider.GetRequiredService<DatabaseInitializer>().InitializeAsync();

app.UseExceptionHandler();
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

app.MapApi();
app.MapOpenApi();
app.MapGet("/swagger", () => Results.Content(SwaggerPage, "text/html; charset=utf-8")).AllowAnonymous();

app.Run();

static void EnsureSqliteDirectory(string connectionString)
{
    var source = new SqliteConnectionStringBuilder(connectionString).DataSource;
    if (string.IsNullOrEmpty(source) || source.StartsWith("file:", StringComparison.Ordinal) || source == ":memory:") return;
    var directory = Path.GetDirectoryName(Path.GetFullPath(source));
    if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
}

/// <summary>Нужна для WebApplicationFactory в интеграционных тестах.</summary>
public partial class Program
{
    private const string SwaggerPage = """
        <!doctype html>
        <html lang="ru"><head><meta charset="utf-8"><title>Кредитный кабинет — API</title>
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui.css"></head>
        <body><div id="ui"></div>
        <script src="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
        <script>window.ui = SwaggerUIBundle({ url: '/openapi/v1.json', dom_id: '#ui' });</script>
        </body></html>
        """;
}
