using CreditCabinet.Domain.Applications;

namespace CreditCabinet.Domain.Decisioning;

/// <summary>Черновик решения для аналитика: от LLM-ассистента или (явно помеченный) от правил.</summary>
public sealed record AiDraft
{
    /// <summary>"llm" или "rules".</summary>
    public string Source { get; init; } = "";
    public string Model { get; init; } = "";
    public DecisionKind Recommendation { get; init; }
    public long? Amount { get; init; }
    public int? Term { get; init; }
    public OfferReason? OfferReason { get; init; }
    public List<DocumentKey> Documents { get; init; } = [];
    public List<DeclineReason> DeclineReasons { get; init; } = [];
    public string CommentForClient { get; init; } = "";
    public List<string> Rationale { get; init; } = [];
    public List<string> Risks { get; init; } = [];
    public List<string> Verify { get; init; } = [];
    public DateTime CreatedAt { get; init; }
}
