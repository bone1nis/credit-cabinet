namespace CreditCabinet.Api.Configuration;

/// <summary>Необязательное извлечение полей из документов; независимо от скоринга и ассистента.</summary>
public sealed class DocumentExtractionOptions
{
    public string Mode { get; set; } = "Disabled";
    public string BaseUrl { get; set; } = "http://localhost:8001";
    public int TimeoutSeconds { get; set; } = 60;
}
