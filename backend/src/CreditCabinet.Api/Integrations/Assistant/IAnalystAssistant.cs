namespace CreditCabinet.Api.Integrations.Assistant;

/// <summary>LLM с открытыми весами (Ollama и др.), развёрнутая внутри нашего Docker.</summary>
public interface IAnalystAssistant
{
    bool Enabled { get; }
    Task<AssistantReview> ReviewAsync(AssistantReviewRequest request, CancellationToken ct);
    Task<AssistantAdvice> AdviseAsync(AssistantAdviceRequest request, CancellationToken ct);
}
