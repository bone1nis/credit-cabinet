namespace CreditCabinet.Api.Integrations.Recommendation;

public sealed record ProductRecommendation(string ProductCode, double Confidence, string Reason, string Source);

/// <summary>Подбор продукта по тексту цели (ml-services, POST /recommend).</summary>
public interface IProductRecommender
{
    Task<ProductRecommendation> RecommendAsync(string purposeText, CancellationToken ct);
}
