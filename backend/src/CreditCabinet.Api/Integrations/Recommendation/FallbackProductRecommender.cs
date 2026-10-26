using CreditCabinet.Api.Configuration;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Integrations.Recommendation;

/// <summary>ИИ-подбор (если включён) с откатом на заглушку по ключевым словам. Источник в ответе: «ai» или «stub».
/// Ошибка ИИ не доходит до клиента: основной путь работает без ML.</summary>
public sealed class FallbackProductRecommender(AiProductRecommender ai, IOptions<RecommendationOptions> options,
    ILogger<FallbackProductRecommender> log) : IProductRecommender
{
    public async Task<ProductRecommendation> RecommendAsync(string purposeText, CancellationToken ct)
    {
        if (options.Value.Mode == "Http")
        {
            try { return await ai.RecommendAsync(purposeText, ct); }
            catch (MlUnavailableException e) { log.LogWarning(e, "ИИ-подбор продукта недоступен, используется подбор по ключевым словам."); }
        }
        return KeywordProductRecommender.Recommend(purposeText);
    }
}
