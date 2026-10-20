using CreditCabinet.Domain;

namespace CreditCabinet.Api.Integrations;

/// <summary>Внешний сервис недоступен, ответил ошибкой или нарушил контракт. Заявка при этом не теряется.</summary>
public sealed class MlUnavailableException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>Мок ЕГРЮЛ/ФНС (ml-services, GET /company/{inn}). null — компании нет.</summary>
public interface IRegistryClient
{
    Task<RegistryRecord?> GetCompanyAsync(string inn, CancellationToken ct);
}

/// <summary>Мок БКИ (ml-services, GET /credit-history/{inn}). null — истории нет.</summary>
public interface ICreditBureauClient
{
    Task<CreditHistoryRecord?> GetHistoryAsync(string inn, CancellationToken ct);
}

/// <summary>Параметры скоринга. Первые девять — из ТЗ, остальные — предложенное расширение (docs/ml-contract.md).</summary>
public sealed record ScoreRequest(
    string Inn,
    int BusinessAgeMonths,
    long AnnualRevenue,
    double RevenueGrowth,
    long TotalDebt,
    int MaxOverdueDays12m,
    string Okved,
    long RequestedAmount,
    int TermMonths,
    long AnnualExpenses,
    long MonthlyDebtPayments,
    int CurrentOverdueDays,
    string Product,
    CompanyStatus CompanyStatus);

/// <summary>Скоринг (ml-scoring, POST /score). Тот же метод используется для «а что если».</summary>
public interface IScoringClient
{
    Task<ScoringSnapshot> ScoreAsync(ScoreRequest request, CancellationToken ct);
}

public sealed record ProductRecommendation(string ProductCode, double Confidence, string Reason, string Source);

/// <summary>Подбор продукта по тексту цели (ml-services, POST /recommend).</summary>
public interface IProductRecommender
{
    Task<ProductRecommendation> RecommendAsync(string purposeText, CancellationToken ct);
}

// ---------- LLM-ассистент (ml-assistant) ----------

public sealed record AssistantReviewRequest(
    string ApplicationNumber,
    string Product,
    string ProductName,
    long RequestedAmount,
    int RequestedTermMonths,
    string Purpose,
    string Description,
    long? Revenue,
    long? Expenses,
    long? Debt,
    long? MonthlyPayments,
    RegistryRecord? Company,
    CreditHistoryRecord? CreditHistory,
    ScoringSnapshot Scoring,
    IReadOnlyList<string> RuleTrace,
    double? DebtLoad,
    double? AmountToRevenue,
    double MaxDebtLoad,
    double MaxAmountToRevenue,
    long? SuggestedAmount,
    int? SuggestedTermMonths);

public sealed record AssistantReview(
    DecisionKind Recommendation,
    long? Amount,
    int? TermMonths,
    OfferReason? OfferReason,
    IReadOnlyList<DocumentKey> Documents,
    IReadOnlyList<DeclineReason> DeclineReasons,
    string CommentForClient,
    IReadOnlyList<string> Rationale,
    IReadOnlyList<string> Risks,
    IReadOnlyList<string> Verify,
    string Model);

public sealed record AssistantAdviceRequest(
    string ApplicationNumber,
    string CompanyName,
    long? Revenue,
    long? Expenses,
    long? MonthlyPayments,
    ScoringSnapshot? Scoring,
    IReadOnlyList<AdviceLimitInput> Limits);

public sealed record AdviceLimitInput(string Product, string ProductName, long MaxAmount, int TermMonths, double MonthlyPayment);

public sealed record AssistantAdvice(string Summary, IReadOnlyList<(string Title, string Text)> Recommendations, string Model);

/// <summary>LLM с открытыми весами (Ollama и др.), развёрнутая внутри нашего Docker.</summary>
public interface IAnalystAssistant
{
    bool Enabled { get; }
    Task<AssistantReview> ReviewAsync(AssistantReviewRequest request, CancellationToken ct);
    Task<AssistantAdvice> AdviseAsync(AssistantAdviceRequest request, CancellationToken ct);
}

public sealed class DisabledAssistant : IAnalystAssistant
{
    public bool Enabled => false;

    public Task<AssistantReview> ReviewAsync(AssistantReviewRequest request, CancellationToken ct) =>
        throw new MlUnavailableException("LLM-ассистент не подключён (Integrations:Assistant:Mode = Disabled).");

    public Task<AssistantAdvice> AdviseAsync(AssistantAdviceRequest request, CancellationToken ct) =>
        throw new MlUnavailableException("LLM-ассистент не подключён (Integrations:Assistant:Mode = Disabled).");
}
