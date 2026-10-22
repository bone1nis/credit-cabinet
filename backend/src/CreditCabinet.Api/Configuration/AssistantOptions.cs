namespace CreditCabinet.Api.Configuration;

public sealed class AssistantOptions
{
    /// <summary>Disabled — LLM не подключена, черновик решения строят правила; Http — ml-assistant (Ollama и др.).</summary>
    public string Mode { get; set; } = "Disabled";
    public string BaseUrl { get; set; } = "";
    public int TimeoutSeconds { get; set; } = 30;
    /// <summary>Если LLM недоступна или ответила негодным решением — построить черновик правилами (с пометкой source = rules).</summary>
    public bool FallbackToRules { get; set; } = true;
}
