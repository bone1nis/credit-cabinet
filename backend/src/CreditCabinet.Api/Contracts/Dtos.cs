using CreditCabinet.Domain;

namespace CreditCabinet.Api.Contracts;

// Контракт с frontend: docs/api-draft.md. Имена полей — camelCase, enum — snake_case.

public sealed record ErrorResponse(string Code, string Message, IReadOnlyDictionary<string, string>? Fields = null);

public sealed record LoginRequest(string Email, string Password);
public sealed record UserDto(Guid Id, string Email, UserRole Role, string DisplayName, string Subtitle, string? CompanyInn);
public sealed record LoginResponse(string AccessToken, DateTime ExpiresAt, UserDto User);

public sealed record CompanyInfoDto(
    CompanySource Source, string Name, string Inn, string? Ogrn, string? Director, string RegisteredAt, string Okved, string Address);

public sealed record ApplicationFormDto(
    long? Amount, int? Term, string Purpose, string What, string Inn, CompanyInfoDto? Company,
    string ContactName, string Position, string Phone,
    long? Revenue, long? Expenses, long? Debt, long? Payments,
    Dictionary<string, bool> FromStatement, bool Consent);

public sealed record AttachmentDto(
    Guid Id, string Name, long Size, string MimeType, DateTime UploadedAt, AttachmentOrigin Origin, bool Demo);

public sealed record HistoryEntryDto(DateTime At, string Actor, ApplicationStatus? From, ApplicationStatus To, string Text);

public sealed record RateAdjustmentDto(string Code, double Delta, string Text);
/// <summary>Ставка с основанием. Rate — годовая доля (0.2 = 20%). Complete=false — часть фактов неизвестна, ставка предварительная.</summary>
public sealed record RateQuoteDto(double BaseRate, double Rate, IReadOnlyList<RateAdjustmentDto> Adjustments, string PolicyVersion, bool Complete);
/// <summary>Rate/RateBasis/PricingVersion отсутствуют у предложений, созданных до ценовой политики: тогда действует ставка продукта.</summary>
public sealed record OfferDto(long Amount, int Term, OfferReason? Reason, string Comment, DateTime ValidUntil,
    double? Rate = null, IReadOnlyList<RateAdjustmentDto>? RateBasis = null, string? PricingVersion = null);
public sealed record DeclineDto(List<DeclineReason> Reasons, string Comment);
public sealed record DocumentRequestDto(List<DocumentKey> Documents, string Comment, DateTime RequestedAt);

public sealed record ScoreFactorDto(string Feature, string Impact, string Text);
public sealed record ScoringDto(
    int Score, RiskLevel RiskLevel, double ProbabilityOfDefault, List<ScoreFactorDto> Factors, string ModelVersion, bool IsStub, DateTime At);

public sealed record RegistryDto(
    string Inn, string Name, CompanyStatus Status, string RegisteredAt, string Director, string Okved, string OkvedName,
    string Address, long? FnsRevenue12m);
public sealed record CreditHistoryDto(
    int ActiveLoans, long TotalDebt, long MonthlyPayments, int MaxOverdueDays12m, int CurrentOverdueDays);
public sealed record EnrichmentDto(RegistryDto? Registry, CreditHistoryDto? CreditHistory, DateTime At, string Source);

public sealed record AiDraftDto(
    string Source, string Model, DecisionKind Recommendation, long? Amount, int? Term, OfferReason? OfferReason,
    List<DocumentKey> Documents, List<DeclineReason> DeclineReasons, string CommentForClient,
    List<string> Rationale, List<string> Risks, List<string> Verify, DateTime CreatedAt);

/// <summary>Автоматическая обработка задерживается: внешний сервис недоступен, backend повторит попытку.</summary>
public sealed record ProcessingDto(string Message, int Attempts, DateTime NextAttemptAt);

public sealed record NavigatorObstacleDto(string Code, string Category, string Confirmation,
    IReadOnlyList<string> Fields, object? Period, string Message);
public sealed record NavigatorDto(Guid Revision, DateTime CalculatedAt, string State, string OriginalRequestStatus,
    IReadOnlyList<NavigatorObstacleDto> Obstacles, string CandidateState, IReadOnlyList<object> Candidates);

public sealed record ApplicationDto(
    Guid Id,
    string Number,
    string Ownership,
    string Product,
    ApplicationStatus Status,
    int Version,
    ApplicationFormDto Form,
    Dictionary<string, AttachmentDto> Documents,
    int Step,
    int MaxStep,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    DateTime? SubmittedAt,
    List<HistoryEntryDto> History,
    OfferDto? Offer,
    DeclineDto? Decline,
    DocumentRequestDto? DocumentRequest,
    // Расширение контракта (необязательные поля, frontend может их не использовать):
    ScoringDto? Scoring,
    EnrichmentDto? Enrichment,
    AiDraftDto? AiDraft,
    ProcessingDto? Processing,
    List<string>? DecisionTrace,
    NavigatorDto? Navigator = null,
    RateQuoteDto? Pricing = null);

public sealed record DraftRequest(
    string Product, ApplicationFormDto Form, Dictionary<string, AttachmentDto>? Documents, int Step, int MaxStep);

public sealed record ProvideDocumentsRequest(Dictionary<string, AttachmentDto> Documents);

/// <summary>Решение аналитика. Обязательные поля зависят от kind (docs/api-draft.md).</summary>
public sealed record DecisionRequest(
    DecisionKind Kind,
    string? Comment,
    long? Amount,
    int? Term,
    OfferReason? Reason,
    List<DocumentKey>? Documents,
    List<DeclineReason>? Reasons);

public sealed record OfferResponseRequest(OfferAnswer Response);

public sealed record CreditPolicyDto(double MaxDebtLoad);

public sealed record WhatIfRequest(long Amount, int Term);

public sealed record WhatIfResponse(
    ScoringDto? Scoring,
    DecisionKind? Outlook,
    bool NeedsAnalyst,
    long? CounterAmount,
    int? CounterTerm,
    double MonthlyPayment,
    double? DebtLoad,
    string Explanation,
    List<string> Trace,
    RateQuoteDto? Pricing = null);

public sealed record ProductDto(
    string Id, string Name, string ForText, long MinAmount, long MaxAmount, int MinTerm, int MaxTerm, double Rate,
    List<DocumentKey> RequiredDocuments, List<DocumentKey> OptionalDocuments, List<string> Purposes, string Note);

public sealed record RecommendRequest(string PurposeText);
public sealed record RecommendResponse(string ProductCode, double Confidence, string Reason, string Source);

public sealed record DownloadUrlResponse(string Url);

public sealed record AdviceResponse(
    string Source, string Summary, List<AdviceLimitDto> Limits, List<AdviceItemDto> Recommendations);
public sealed record AdviceLimitDto(string Product, string ProductName, long MaxAmount, int Term, double MonthlyPayment);
public sealed record AdviceItemDto(string Title, string Text);

public sealed record SimulatorRunResponse(int Processed, int Skipped, List<string> Numbers);
public sealed record GenerateRequest(int? Count);
