namespace CreditCabinet.Api.Integrations.Assistant;

public sealed class DisabledAssistant : IAnalystAssistant
{
    public bool Enabled => false;

    public Task<AssistantReview> ReviewAsync(AssistantReviewRequest request, CancellationToken ct) =>
        throw new MlUnavailableException("LLM-ассистент не подключён (Integrations:Assistant:Mode = Disabled).");

    public Task<AssistantAdvice> AdviseAsync(AssistantAdviceRequest request, CancellationToken ct) =>
        throw new MlUnavailableException("LLM-ассистент не подключён (Integrations:Assistant:Mode = Disabled).");
}
