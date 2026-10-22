namespace CreditCabinet.Api.Configuration;

public sealed class ServiceEndpoint
{
    public string BaseUrl { get; set; } = "";
    public int TimeoutSeconds { get; set; } = 2;
}
