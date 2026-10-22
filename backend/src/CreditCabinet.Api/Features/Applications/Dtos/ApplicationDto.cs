using CreditCabinet.Domain.Applications;

namespace CreditCabinet.Api.Features.Applications.Dtos;

public sealed record CompanyInfoDto(
    CompanySource Source, string Name, string Inn, string? Ogrn, string? Director, string RegisteredAt, string Okved, string Address);

public sealed record ApplicationFormDto(
    long? Amount, int? Term, string Purpose, string What, string Inn, CompanyInfoDto? Company,
    string ContactName, string Position, string Phone,
    long? Revenue, long? Expenses, long? Debt, long? Payments,
    Dictionary<string, bool> FromStatement, bool Consent, long? PurchaseCost = null, long? OwnFunds = null);

public sealed record AttachmentDto(
    Guid Id, string Name, long Size, string MimeType, DateTime UploadedAt, AttachmentOrigin Origin, bool Demo);

public sealed record HistoryEntryDto(DateTime At, string Actor, ApplicationStatus? From, ApplicationStatus To, string Text);

/// <summary>Rate/RateBasis/PricingVersion отсутствуют у предложений, созданных до ценовой политики: тогда действует ставка продукта.</summary>
public sealed record OfferDto(long Amount, int Term, OfferReason? Reason, string Comment, DateTime ValidUntil,
    double? Rate = null, IReadOnlyList<RateAdjustmentDto>? RateBasis = null, string? PricingVersion = null);

public sealed record DeclineDto(List<DeclineReason> Reasons, string Comment);

public sealed record DocumentRequestDto(List<DocumentKey> Documents, string Comment, DateTime RequestedAt);

/// <summary>Автоматическая обработка задерживается: внешний сервис недоступен, backend повторит попытку.</summary>
public sealed record ProcessingDto(string Message, int Attempts, DateTime NextAttemptAt);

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
    RateQuoteDto? Pricing = null,
    /// <summary>Есть ответ клиента по текущей ревизии диагностики (выбор варианта или «не подходит»); для отметки в очереди банка.</summary>
    bool ClientResponded = false);
