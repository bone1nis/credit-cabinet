using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Integrations.Assistant;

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
