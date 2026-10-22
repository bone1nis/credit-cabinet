namespace CreditCabinet.Api.Configuration;

/// <summary>Необязательная сценарная оценка денежных потоков; независимо от скоринга.</summary>
public sealed class CashflowOptions
{
    public string Mode { get; set; } = "Disabled";
    public string BaseUrl { get; set; } = "http://localhost:8002";
    public int TimeoutSeconds { get; set; } = 10;
}
