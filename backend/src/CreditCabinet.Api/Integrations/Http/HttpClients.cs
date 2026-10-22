using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using CreditCabinet.Api.Integrations.Bureau;
using CreditCabinet.Api.Integrations.Recommendation;
using CreditCabinet.Api.Integrations.Registry;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Integrations.Http;

/// <summary>Общий транспорт к ML-сервисам. Любая сетевая ошибка и любой неожиданный ответ — MlUnavailableException.</summary>
internal static class MlHttp
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        DictionaryKeyPolicy = JsonNamingPolicy.SnakeCaseLower,
    };

    public static async Task<T?> GetAsync<T>(HttpClient http, string path, CancellationToken ct) where T : class
    {
        try
        {
            using var response = await http.GetAsync(path, ct);
            if (response.StatusCode == HttpStatusCode.NotFound) return null;
            await EnsureOk(response, path, ct);
            return await response.Content.ReadFromJsonAsync<T>(Json, ct)
                   ?? throw new MlUnavailableException($"Пустой ответ сервиса ({path}).");
        }
        catch (Exception e) when (e is not MlUnavailableException and not OperationCanceledException || IsTimeout(e, ct))
        {
            throw Wrap(e, path);
        }
    }

    public static async Task<TResponse> PostAsync<TRequest, TResponse>(
        HttpClient http, string path, TRequest body, CancellationToken ct)
    {
        try
        {
            using var response = await http.PostAsJsonAsync(path, body, Json, ct);
            await EnsureOk(response, path, ct);
            return await response.Content.ReadFromJsonAsync<TResponse>(Json, ct)
                   ?? throw new MlUnavailableException($"Пустой ответ сервиса ({path}).");
        }
        catch (Exception e) when (e is not MlUnavailableException and not OperationCanceledException || IsTimeout(e, ct))
        {
            throw Wrap(e, path);
        }
    }

    private static bool IsTimeout(Exception e, CancellationToken ct) => e is OperationCanceledException && !ct.IsCancellationRequested;

    private static MlUnavailableException Wrap(Exception e, string path) => e switch
    {
        OperationCanceledException => new MlUnavailableException($"Сервис не ответил вовремя ({path}).", e),
        HttpRequestException => new MlUnavailableException($"Сервис недоступен ({path}).", e),
        JsonException => new MlUnavailableException($"Сервис вернул ответ не по контракту ({path}).", e),
        _ => new MlUnavailableException($"Ошибка обращения к сервису ({path}).", e),
    };

    private static async Task EnsureOk(HttpResponseMessage response, string path, CancellationToken ct)
    {
        if (response.IsSuccessStatusCode) return;
        // Формат ошибок ML-сервисов: {"error": {"code": "...", "message": "..."}}
        string detail = "";
        try
        {
            var error = await response.Content.ReadFromJsonAsync<MlErrorEnvelope>(Json, ct);
            if (error?.Error is { } e) detail = $": {e.Code} — {e.Message}";
        }
        catch (Exception)
        {
            // тело ошибки необязательно
        }
        throw new MlUnavailableException($"Сервис ответил {(int)response.StatusCode} ({path}){detail}");
    }

    private sealed record MlErrorEnvelope(MlError? Error);
    private sealed record MlError(string? Code, string? Message);
}

// ---- DTO по контракту docs/ml-contract.md (snake_case, имена с цифрами заданы явно) ----

internal sealed class MlCompany
{
    public string Inn { get; set; } = "";
    public string Name { get; set; } = "";
    [JsonRequired] public string? Status { get; set; }
    public string RegisteredAt { get; set; } = "";
    public string Director { get; set; } = "";
    public string Okved { get; set; } = "";
    public string OkvedName { get; set; } = "";
    public string Address { get; set; } = "";
    public string? Ogrn { get; set; }
    [JsonPropertyName("fns_revenue_12m")] public long? FnsRevenue12m { get; set; }
    public double? RevenueGrowth { get; set; }
}

internal sealed class MlCreditHistory
{
    public string Inn { get; set; } = "";
    [JsonRequired] public int ActiveLoans { get; set; }
    [JsonRequired] public long TotalDebt { get; set; }
    [JsonRequired] public long MonthlyPayments { get; set; }
    [JsonRequired, JsonPropertyName("max_overdue_days_12m")] public int MaxOverdueDays12m { get; set; }
    [JsonRequired] public int CurrentOverdueDays { get; set; }
}

internal sealed class MlScoreRequest
{
    public string Inn { get; set; } = "";
    public int BusinessAgeMonths { get; set; }
    public long AnnualRevenue { get; set; }
    public double RevenueGrowth { get; set; }
    public long TotalDebt { get; set; }
    [JsonPropertyName("max_overdue_days_12m")] public int MaxOverdueDays12m { get; set; }
    public string Okved { get; set; } = "";
    public long RequestedAmount { get; set; }
    public int TermMonths { get; set; }
    public long AnnualExpenses { get; set; }
    public long MonthlyDebtPayments { get; set; }
    public int CurrentOverdueDays { get; set; }
    public string Product { get; set; } = "";
    public string CompanyStatus { get; set; } = "active";
}

internal sealed class MlScoreResponse
{
    [JsonRequired] public int Score { get; set; }
    [JsonRequired] public string? RiskLevel { get; set; }
    [JsonRequired] public double ProbabilityOfDefault { get; set; }
    [JsonRequired] public List<MlFactor>? Factors { get; set; }
    [JsonRequired] public string? ModelVersion { get; set; }
}

internal sealed class MlFactor
{
    public string Feature { get; set; } = "";
    public string Impact { get; set; } = "";
    public string Text { get; set; } = "";
}

internal sealed record MlRecommendRequest(string PurposeText);
internal sealed record MlRecommendResponse(string ProductCode, double Confidence, string Reason);

/// <summary>ml-services: реестр, БКИ, подбор продукта.</summary>
public sealed class MlServicesHttpClient(HttpClient http) : IRegistryClient, ICreditBureauClient, IProductRecommender
{
    public async Task<RegistryRecord?> GetCompanyAsync(string inn, CancellationToken ct)
    {
        var c = await MlHttp.GetAsync<MlCompany>(http, $"/company/{Uri.EscapeDataString(inn)}", ct);
        if (c is null) return null;
        if (!Snake.TryParse<CompanyStatus>(c.Status, out var status))
            throw new MlUnavailableException($"Неизвестный статус компании «{c.Status}» в ответе /company.");
        return new RegistryRecord
        {
            Inn = c.Inn, Name = c.Name, Status = status, RegisteredAt = c.RegisteredAt, Director = c.Director,
            Okved = c.Okved, OkvedName = c.OkvedName, Address = c.Address, Ogrn = c.Ogrn,
            FnsRevenue12m = c.FnsRevenue12m, RevenueGrowth = c.RevenueGrowth,
        };
    }

    public async Task<CreditHistoryRecord?> GetHistoryAsync(string inn, CancellationToken ct)
    {
        var h = await MlHttp.GetAsync<MlCreditHistory>(http, $"/credit-history/{Uri.EscapeDataString(inn)}", ct);
        if (h is not null && (h.ActiveLoans < 0 || h.TotalDebt < 0 || h.MonthlyPayments < 0
            || h.MaxOverdueDays12m < 0 || h.CurrentOverdueDays < 0))
            throw new MlUnavailableException("Отрицательные значения в ответе /credit-history не соответствуют контракту.");
        return h is null
            ? null
            : new CreditHistoryRecord
            {
                Inn = h.Inn, ActiveLoans = h.ActiveLoans, TotalDebt = h.TotalDebt, MonthlyPayments = h.MonthlyPayments,
                MaxOverdueDays12m = h.MaxOverdueDays12m, CurrentOverdueDays = h.CurrentOverdueDays,
            };
    }

    public async Task<ProductRecommendation> RecommendAsync(string purposeText, CancellationToken ct)
    {
        var r = await MlHttp.PostAsync<MlRecommendRequest, MlRecommendResponse>(
            http, "/recommend", new MlRecommendRequest(purposeText), ct);
        return new ProductRecommendation(r.ProductCode, r.Confidence, r.Reason, "ml-services");
    }
}

/// <summary>ml-scoring.</summary>
public sealed class ScoringHttpClient(HttpClient http, TimeProvider clock) : IScoringClient
{
    public async Task<ScoringSnapshot> ScoreAsync(ScoreRequest r, CancellationToken ct)
    {
        var body = new MlScoreRequest
        {
            Inn = r.Inn, BusinessAgeMonths = r.BusinessAgeMonths, AnnualRevenue = r.AnnualRevenue, RevenueGrowth = r.RevenueGrowth,
            TotalDebt = r.TotalDebt, MaxOverdueDays12m = r.MaxOverdueDays12m, Okved = r.Okved, RequestedAmount = r.RequestedAmount,
            TermMonths = r.TermMonths, AnnualExpenses = r.AnnualExpenses, MonthlyDebtPayments = r.MonthlyDebtPayments,
            CurrentOverdueDays = r.CurrentOverdueDays, Product = r.Product, CompanyStatus = Snake.Name(r.CompanyStatus),
        };
        var response = await MlHttp.PostAsync<MlScoreRequest, MlScoreResponse>(http, "/score", body, ct);
        if (response.Score is < 0 or > 100)
            throw new MlUnavailableException($"Оценка {response.Score} вне диапазона 0–100.");
        if (!Snake.TryParse<RiskLevel>(response.RiskLevel, out var risk))
            throw new MlUnavailableException($"Неизвестный уровень риска «{response.RiskLevel}» в ответе /score.");
        if (!double.IsFinite(response.ProbabilityOfDefault) || response.ProbabilityOfDefault is < 0 or > 1)
            throw new MlUnavailableException("Вероятность дефолта в ответе /score вне диапазона 0–1.");
        if (string.IsNullOrWhiteSpace(response.ModelVersion))
            throw new MlUnavailableException("В ответе /score не указана версия модели.");
        if (response.Factors is null || response.Factors.Any(f => f is null
            || string.IsNullOrWhiteSpace(f.Feature) || f.Impact is not ("positive" or "negative")
            || string.IsNullOrWhiteSpace(f.Text) || f.Text.Length > 200))
            throw new MlUnavailableException("Факторы риска в ответе /score не соответствуют контракту.");
        return new ScoringSnapshot
        {
            Score = response.Score, RiskLevel = risk, ProbabilityOfDefault = response.ProbabilityOfDefault,
            Factors = response.Factors.Select(f => new ScoreFactor { Feature = f.Feature, Impact = f.Impact, Text = f.Text }).ToList(),
            ModelVersion = response.ModelVersion, IsStub = false, At = clock.GetUtcNow().UtcDateTime,
        };
    }
}
