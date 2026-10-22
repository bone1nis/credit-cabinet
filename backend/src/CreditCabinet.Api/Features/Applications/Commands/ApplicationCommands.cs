using CreditCabinet.Api.Features.Files;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;

namespace CreditCabinet.Api.Features.Applications.Commands;

// Команды — вход прикладного слоя. HTTP-запросы (Dtos) переводятся в них на границе, в ApplicationMapper.

public sealed record SaveDraftCommand(
    string Product, ApplicationForm Form, IReadOnlyDictionary<DocumentKey, FileAttachment> Attachments, int Step, int MaxStep);

public sealed record ProvideDocumentsCommand(IReadOnlyDictionary<DocumentKey, FileAttachment> Attachments);

public sealed record DecideCommand(
    DecisionKind Kind, string? Comment, long? Amount, int? Term, OfferReason? Reason,
    IReadOnlyList<DocumentKey>? Documents, IReadOnlyList<DeclineReason>? Reasons);

public sealed record NavigatorResponseCommand(Guid Revision, string Kind, string? CandidateId, string? Reason, string? Comment);

/// <summary>Параметры «а что если»: пересчёт оценки и исхода при другой сумме и сроке.</summary>
public sealed record WhatIfQuery(long Amount, int Term);
