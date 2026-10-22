using CreditCabinet.Domain.Decisioning;

namespace CreditCabinet.Api.Features.Applications.Assistance;

public static class AiDraftMapper
{
    public static DecisionOutcome ToOutcome(AiDraft d) => new(
        d.Recommendation, d.CommentForClient.Trim(), d.Amount, d.Term, d.OfferReason, d.Documents, d.DeclineReasons);
}
