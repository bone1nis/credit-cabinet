using CreditCabinet.Api.Integrations.Assistant;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Integrations.Http;

internal sealed record MlReviewRequest(
    MlReviewApplication Application, MlCompany? Company, MlCreditHistory? CreditHistory, MlScoreResponse Scoring, MlRules Rules);

internal sealed record MlReviewApplication(
    string Number, string Product, string ProductName, long RequestedAmount, int TermMonths, string Purpose,
    string Description, long? Revenue, long? Expenses, long? Debt, long? MonthlyPayments);

internal sealed record MlRules(
    List<string> Trace, double? DebtLoad, double? AmountToRevenue, MlLimits Limits, MlCounterSuggestion? SuggestedCounterOffer);

internal sealed record MlLimits(double MaxDebtLoad, double MaxAmountToRevenue);
internal sealed record MlCounterSuggestion(long Amount, int TermMonths);

internal sealed class MlReviewResponse
{
    public string Recommendation { get; set; } = "";
    public MlCounterOffer? CounterOffer { get; set; }
    public List<string>? Documents { get; set; }
    public List<string>? DeclineReasons { get; set; }
    public string CommentForClient { get; set; } = "";
    public List<string>? Rationale { get; set; }
    public List<string>? Risks { get; set; }
    public List<string>? Verify { get; set; }
    public string Model { get; set; } = "";
}

internal sealed class MlCounterOffer
{
    public long Amount { get; set; }
    public int TermMonths { get; set; }
    public string? Reason { get; set; }
}

internal sealed record MlAdviceRequest(
    string ApplicationNumber, string CompanyName, long? Revenue, long? Expenses, long? MonthlyPayments,
    MlScoreResponse? Scoring, List<MlAdviceLimit> Limits);

internal sealed record MlAdviceLimit(string Product, string ProductName, long MaxAmount, int TermMonths, double MonthlyPayment);

internal sealed class MlAdviceResponse
{
    public string Summary { get; set; } = "";
    public List<MlAdviceItem> Recommendations { get; set; } = [];
    public string Model { get; set; } = "";
}

internal sealed class MlAdviceItem
{
    public string Title { get; set; } = "";
    public string Text { get; set; } = "";
}

/// <summary>ml-assistant: LLM с открытыми весами. Ответ модели — недоверенный ввод: разбирается строго.</summary>
public sealed class AssistantHttpClient(HttpClient http) : IAnalystAssistant
{
    public bool Enabled => true;

    public async Task<AssistantReview> ReviewAsync(AssistantReviewRequest r, CancellationToken ct)
    {
        var body = new MlReviewRequest(
            new MlReviewApplication(r.ApplicationNumber, r.Product, r.ProductName, r.RequestedAmount, r.RequestedTermMonths,
                r.Purpose, r.Description, r.Revenue, r.Expenses, r.Debt, r.MonthlyPayments),
            r.Company is { } c
                ? new MlCompany
                {
                    Inn = c.Inn, Name = c.Name, Status = Snake.Name(c.Status), RegisteredAt = c.RegisteredAt, Director = c.Director,
                    Okved = c.Okved, OkvedName = c.OkvedName, Address = c.Address, Ogrn = c.Ogrn,
                    FnsRevenue12m = c.FnsRevenue12m, RevenueGrowth = c.RevenueGrowth,
                }
                : null,
            r.CreditHistory is { } h
                ? new MlCreditHistory
                {
                    Inn = h.Inn, ActiveLoans = h.ActiveLoans, TotalDebt = h.TotalDebt, MonthlyPayments = h.MonthlyPayments,
                    MaxOverdueDays12m = h.MaxOverdueDays12m, CurrentOverdueDays = h.CurrentOverdueDays,
                }
                : null,
            ToMl(r.Scoring),
            new MlRules(r.RuleTrace.ToList(), r.DebtLoad, r.AmountToRevenue, new MlLimits(r.MaxDebtLoad, r.MaxAmountToRevenue),
                r.SuggestedAmount is { } a && r.SuggestedTermMonths is { } t ? new MlCounterSuggestion(a, t) : null));

        var response = await MlHttp.PostAsync<MlReviewRequest, MlReviewResponse>(http, "/assistant/review", body, ct);

        if (!Snake.TryParse<DecisionKind>(response.Recommendation, out var kind))
            throw new MlUnavailableException($"Неизвестная рекомендация «{response.Recommendation}» в ответе /assistant/review.");

        OfferReason? reason = null;
        if (response.CounterOffer?.Reason is { } rs)
        {
            if (!Snake.TryParse<OfferReason>(rs, out var parsed))
                throw new MlUnavailableException($"Неизвестная причина «{rs}» в ответе /assistant/review.");
            reason = parsed;
        }

        var documents = new List<DocumentKey>();
        foreach (var d in response.Documents ?? [])
        {
            if (!Snake.TryParse<DocumentKey>(d, out var key))
                throw new MlUnavailableException($"Неизвестный документ «{d}» в ответе /assistant/review.");
            documents.Add(key);
        }

        var declines = new List<DeclineReason>();
        foreach (var d in response.DeclineReasons ?? [])
        {
            if (!Snake.TryParse<DeclineReason>(d, out var key))
                throw new MlUnavailableException($"Неизвестная причина отказа «{d}» в ответе /assistant/review.");
            declines.Add(key);
        }

        return new AssistantReview(
            kind, response.CounterOffer?.Amount, response.CounterOffer?.TermMonths, reason, documents, declines,
            response.CommentForClient ?? "", response.Rationale ?? [], response.Risks ?? [], response.Verify ?? [], response.Model);
    }

    public async Task<AssistantAdvice> AdviseAsync(AssistantAdviceRequest r, CancellationToken ct)
    {
        var body = new MlAdviceRequest(
            r.ApplicationNumber, r.CompanyName, r.Revenue, r.Expenses, r.MonthlyPayments,
            r.Scoring is null ? null : ToMl(r.Scoring),
            r.Limits.Select(l => new MlAdviceLimit(l.Product, l.ProductName, l.MaxAmount, l.TermMonths, l.MonthlyPayment)).ToList());
        var response = await MlHttp.PostAsync<MlAdviceRequest, MlAdviceResponse>(http, "/assistant/advice", body, ct);
        return new AssistantAdvice(
            response.Summary, response.Recommendations.Select(i => (i.Title, i.Text)).ToList(), response.Model);
    }

    private static MlScoreResponse ToMl(ScoringSnapshot s) => new()
    {
        Score = s.Score, RiskLevel = Snake.Name(s.RiskLevel), ProbabilityOfDefault = s.ProbabilityOfDefault,
        ModelVersion = s.ModelVersion,
        Factors = s.Factors.Select(f => new MlFactor { Feature = f.Feature, Impact = f.Impact, Text = f.Text }).ToList(),
    };
}
