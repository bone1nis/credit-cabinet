using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CreditCabinet.Api.Common;
using CreditCabinet.Api.Data.Seeding;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Applications.Mapping;
using CreditCabinet.Api.Features.Auth.Dtos;
using CreditCabinet.Api.Features.Chat;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Integrations.Assistant;
using CreditCabinet.Api.Integrations.Bureau;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Api.Integrations.Statements;
using CreditCabinet.Api.Integrations.Stubs;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Risk;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CreditCabinet.Tests.Support;

public sealed class MutableClock : TimeProvider
{
    // JWT middleware проверяет срок по системным часам: фиксированная дата
    // делает все HTTP-тесты невалидными после истечения выданных JWT.
    // Дальше бизнес-время можно сдвигать независимо через Advance.
    private DateTimeOffset _now = DateTimeOffset.UtcNow;
    public override DateTimeOffset GetUtcNow() => _now;
    public void Advance(TimeSpan span) => _now += span;
}

/// <summary>Scoring, который можно «уронить»: проверяем, что заявка не теряется при сбое ML.</summary>
public sealed class FlakyScoring(IScoringClient inner) : IScoringClient
{
    public bool Down { get; set; }
    public Task<ScoringSnapshot> ScoreAsync(ScoreRequest request, CancellationToken ct) =>
        Down ? throw new MlUnavailableException("ml-scoring недоступен (тест)") : inner.ScoreAsync(request, ct);
}

public sealed class FakeAssistant : IAnalystAssistant
{
    public bool Enabled => true;
    public Func<AssistantReviewRequest, AssistantReview>? OnReview { get; set; }
    public int Calls { get; private set; }

    public Task<AssistantReview> ReviewAsync(AssistantReviewRequest request, CancellationToken ct)
    {
        Calls++;
        return OnReview is null
            ? throw new MlUnavailableException("ml-assistant недоступен (тест)")
            : Task.FromResult(OnReview(request));
    }

    public Task<AssistantAdvice> AdviseAsync(AssistantAdviceRequest request, CancellationToken ct) =>
        throw new MlUnavailableException("ml-assistant недоступен (тест)");
}

internal sealed class TestApp : IDisposable
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public const string ClientEmail = "client@demo.local";
    public const string ClientPassword = "client-demo";
    public const string AnalystEmail = "analyst@demo.local";
    public const string AnalystPassword = "analyst-demo";
    public const string OtherEmail = "other@demo.local";

    private readonly SqliteConnection _keepAlive;
    private readonly string _storage = Path.Combine(Path.GetTempPath(), "cc-tests-" + Guid.NewGuid().ToString("N"));
    public WebApplicationFactory<Program> Factory { get; }
    public MutableClock Clock { get; } = new();
    public FlakyScoring Scoring { get; private set; } = null!;
    public FakeAssistant? Assistant { get; }

    public TestApp(bool seedDemo = false, bool assistant = false, Dictionary<string, string?>? settings = null,
        IStatementExtractor? extractor = null, ICreditBureauClient? bureau = null, IScoringClient? scoringClient = null,
        HttpMessageHandler? chatHandler = null, HttpMessageHandler? cashflowHandler = null, HttpMessageHandler? recommendHandler = null)
    {
        var name = "cc" + Guid.NewGuid().ToString("N");
        var connection = $"Data Source=file:{name}?mode=memory&cache=shared";
        _keepAlive = new SqliteConnection(connection);
        _keepAlive.Open();
        if (assistant) Assistant = new FakeAssistant();

        Factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("Database:Provider", "Sqlite");
            b.UseSetting("Database:ConnectionString", connection);
            b.UseSetting("Pipeline:WorkerEnabled", "false");
            b.UseSetting("Demo:SeedDemoData", seedDemo ? "true" : "false");
            b.UseSetting("Storage:Path", _storage);
            b.UseSetting("Auth:Users:2:Email", OtherEmail);
            b.UseSetting("Auth:Users:2:Password", "other-demo");
            b.UseSetting("Auth:Users:2:Role", "client");
            b.UseSetting("Auth:Users:2:DisplayName", "ООО «Другая компания»");
            b.UseSetting("Auth:Users:2:Subtitle", "Иванов Иван, директор");
            foreach (var (key, value) in settings ?? []) b.UseSetting(key, value);
            b.ConfigureTestServices(services =>
            {
                if (chatHandler is not null)
                    services.AddHttpClient<ChatClient>().ConfigurePrimaryHttpMessageHandler(() => chatHandler);
                if (recommendHandler is not null)
                    services.AddHttpClient<CreditCabinet.Api.Integrations.Recommendation.AiProductRecommender>().ConfigurePrimaryHttpMessageHandler(() => recommendHandler);
                if (cashflowHandler is not null)
                    services.AddHttpClient<CreditCabinet.Api.Features.Cashflow.CashflowService>().ConfigurePrimaryHttpMessageHandler(() => cashflowHandler);
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(Clock);
                if (bureau is not null)
                {
                    services.RemoveAll<ICreditBureauClient>();
                    services.AddSingleton<ICreditBureauClient>(bureau);
                }
                if (extractor is not null)
                {
                    services.RemoveAll<IStatementExtractor>();
                    services.AddSingleton<IStatementExtractor>(extractor);
                }
                services.RemoveAll<IScoringClient>();
                services.AddSingleton<IScoringClient>(sp => Scoring ??= new FlakyScoring(scoringClient ?? new StubScoringClient(Clock)));
                if (Assistant is not null)
                {
                    services.RemoveAll<IAnalystAssistant>();
                    services.AddSingleton<IAnalystAssistant>(Assistant);
                }
            });
        });
        _ = Factory.Server; // поднимаем хост, чтобы создалась схема и сид
        Scoring ??= (FlakyScoring)Factory.Services.GetRequiredService<IScoringClient>();
    }

    public async Task<HttpClient> LoginAsync(string email, string password)
    {
        var client = Factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest(email, password), Json);
        response.EnsureSuccessStatusCode();
        var login = (await response.Content.ReadFromJsonAsync<LoginResponse>(Json))!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", login.AccessToken);
        return client;
    }

    public Task<HttpClient> ClientAsync() => LoginAsync(ClientEmail, ClientPassword);
    public Task<HttpClient> AnalystAsync() => LoginAsync(AnalystEmail, AnalystPassword);

    public async Task<T> WithScopeAsync<T>(Func<IServiceProvider, Task<T>> action)
    {
        using var scope = Factory.Services.CreateScope();
        return await action(scope.ServiceProvider);
    }

    public void Dispose()
    {
        Factory.Dispose();
        _keepAlive.Dispose();
        try { if (Directory.Exists(_storage)) Directory.Delete(_storage, true); }
        catch (IOException) { }
    }
}

internal static class Http
{
    public static async Task<HttpResponseMessage> SendAsync(
        this HttpClient client, HttpMethod method, string url, object? body = null, int? version = null, string? key = null)
    {
        var request = new HttpRequestMessage(method, url);
        if (body is not null) request.Content = JsonContent.Create(body, options: TestApp.Json);
        if (version is not null) request.Headers.TryAddWithoutValidation("If-Match", version.ToString());
        if (key is not null) request.Headers.TryAddWithoutValidation("Idempotency-Key", key);
        return await client.SendAsync(request);
    }

    public static async Task<T> ReadAsync<T>(this HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode} {response.RequestMessage?.RequestUri}: {text}");
        return JsonSerializer.Deserialize<T>(text, TestApp.Json)!;
    }

    public static async Task<ErrorResponse> ErrorAsync(this HttpResponseMessage response, int expectedStatus)
    {
        var text = await response.Content.ReadAsStringAsync();
        Assert.True((int)response.StatusCode == expectedStatus, $"ожидали {expectedStatus}, получили {(int)response.StatusCode}: {text}");
        return JsonSerializer.Deserialize<ErrorResponse>(text, TestApp.Json)!;
    }
}

internal static class Scenario
{
    public static DraftRequest DraftOf(string inn = "7701234567", bool consent = true)
    {
        var c = TestCompanies.Find(inn)!;
        var now = new DateTime(2026, 10, 20, 0, 0, 0, DateTimeKind.Utc);
        var company = new CompanyInfo
        {
            Source = CompanySource.Registry, Name = c.Name, Inn = c.Inn, Ogrn = c.Ogrn, Director = c.Director,
            RegisteredAt = c.RegisteredAt(now).ToString("dd.MM.yyyy"), Okved = $"{c.Okved} — {c.OkvedName}", Address = c.Address,
        };
        var form = DatabaseInitializer.FormOf(c, company);
        form = form with { Consent = consent };
        var documents = new Dictionary<string, AttachmentDto>();
        var keys = c.Product == "equipment" ? new[] { "invoice", "statement" } : ["statement"];
        foreach (var key in keys)
            documents[key] = new AttachmentDto(Guid.NewGuid(), $"{key}.pdf", 100_000, "application/pdf", now, AttachmentOrigin.Application, true);
        return new DraftRequest(c.Product, ApplicationMapper.ToDto(form), documents, 5, 5);
    }

    public static async Task<ApplicationDto> SubmitAsync(HttpClient client, string inn = "7701234567")
    {
        var id = Guid.NewGuid();
        var draft = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", DraftOf(inn), version: 0, key: "d-" + id)).ReadAsync<ApplicationDto>();
        return await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/submit", null, draft.Version, "s-" + id)).ReadAsync<ApplicationDto>();
    }
}
