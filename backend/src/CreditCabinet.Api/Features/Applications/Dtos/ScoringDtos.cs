using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Features.Applications.Dtos;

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
