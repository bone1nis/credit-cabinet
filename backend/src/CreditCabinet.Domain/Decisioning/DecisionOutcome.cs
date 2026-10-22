using CreditCabinet.Domain.Applications;

namespace CreditCabinet.Domain.Decisioning;

public sealed record DecisionOutcome(
    DecisionKind Kind,
    string Comment,
    long? Amount = null,
    int? Term = null,
    OfferReason? OfferReason = null,
    IReadOnlyList<DocumentKey>? Documents = null,
    IReadOnlyList<DeclineReason>? DeclineReasons = null);
