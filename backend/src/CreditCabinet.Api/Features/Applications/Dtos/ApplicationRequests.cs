using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;

namespace CreditCabinet.Api.Features.Applications.Dtos;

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
