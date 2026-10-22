namespace CreditCabinet.Api.Configuration;

public sealed class IntegrationsOptions
{
    /// <summary>Stub — встроенные заглушки (backend работает без ML); Http — настоящие ml-services и ml-scoring.
    /// В режиме Http при ошибке сервиса заглушки не подставляются.</summary>
    public string Mode { get; set; } = "Stub";
    /// <summary>ml-services: моки ЕГРЮЛ/ФНС, БКИ, подбор продукта.</summary>
    public ServiceEndpoint Services { get; set; } = new() { BaseUrl = "http://localhost:8001", TimeoutSeconds = 2 };
    /// <summary>ml-scoring: скоринг.</summary>
    public ServiceEndpoint Scoring { get; set; } = new() { BaseUrl = "http://localhost:8002", TimeoutSeconds = 2 };
    public AssistantOptions Assistant { get; set; } = new() { BaseUrl = "http://localhost:8003" };
}
