namespace CreditCabinet.Api.Configuration;

/// <summary>Необязательный ИИ-подбор продукта по свободному тексту цели (раздел «Recommendation»).
/// Disabled — только заглушка по ключевым словам. Http — сначала внешний сервис, при ошибке/невалидном ответе — заглушка.</summary>
public sealed class RecommendationOptions
{
    public string Mode { get; set; } = "Disabled";
    public string BaseUrl { get; set; } = "http://127.0.0.1:8003";
    public string ServiceToken { get; set; } = "";
    public int TimeoutSeconds { get; set; } = 8;
}
