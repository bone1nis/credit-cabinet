namespace CreditCabinet.Api.Configuration;

/// <summary>Клиентский помощник; независим от прежнего черновика решения аналитика.</summary>
public sealed class ChatOptions
{
    public string Mode { get; set; } = "Disabled";
    public string BaseUrl { get; set; } = "http://127.0.0.1:8003";
    public string ServiceToken { get; set; } = "";
    public int TimeoutSeconds { get; set; } = 40;
}
