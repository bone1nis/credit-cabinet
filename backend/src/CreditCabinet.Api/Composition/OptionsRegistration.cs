using CreditCabinet.Api.Configuration;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Decisioning;

namespace CreditCabinet.Api.Composition;

public static class OptionsRegistration
{
    /// <summary>Читает и проверяет конфигурацию; при неверных значениях приложение не стартует (понятное сообщение).</summary>
    public static IServiceCollection AddAppOptions(this IServiceCollection services, IConfiguration cfg, IHostEnvironment env)
    {
        var auth = cfg.GetSection("Auth").Get<AuthOptions>() ?? new();
        var products = cfg.GetSection("LoanProducts").Get<List<LoanProductOptions>>() ?? [];

        if (env.IsProduction() && auth.JwtKey == AuthOptions.DefaultKey)
            throw new InvalidOperationException("В Production задайте свой ключ подписи токенов: Auth__JwtKey.");
        if (auth.JwtKey.Length < 32)
            throw new InvalidOperationException("Auth:JwtKey должен быть не короче 32 символов.");
        if (products.Count == 0)
            throw new InvalidOperationException("Не задан ни один продукт (раздел LoanProducts).");
        foreach (var p in products)
        {
            if (p.MinAmount <= 0 || p.MinAmount > p.MaxAmount || p.MinTerm <= 0 || p.MinTerm > p.MaxTerm || p.Rate <= 0 || p.Purposes.Count == 0)
                throw new InvalidOperationException($"Продукт «{p.Id}» задан некорректно: проверьте лимиты, сроки, ставку и цели.");
        }

        services.Configure<DatabaseOptions>(cfg.GetSection("Database"));
        services.Configure<AuthOptions>(cfg.GetSection("Auth"));
        services.Configure<IntegrationsOptions>(cfg.GetSection("Integrations"));
        services.AddOptions<ChatOptions>().Bind(cfg.GetSection("Chat"))
            .Validate(o => o.Mode is "Disabled" or "Http", "Chat:Mode должен быть Disabled или Http.")
            .Validate(o => o.TimeoutSeconds is >= 1 and <= 150, "Chat:TimeoutSeconds должен быть от 1 до 150.")
            .Validate(o => Uri.TryCreate(o.BaseUrl, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https",
                "Chat:BaseUrl должен быть HTTP(S)-адресом ML-помощника.")
            .Validate(o => string.IsNullOrEmpty(o.ServiceToken) || o.ServiceToken.Length >= 32, "Chat:ServiceToken должен быть не короче 32 символов.")
            .ValidateOnStart();
        services.AddOptions<RecommendationOptions>().Bind(cfg.GetSection("Recommendation"))
            .Validate(o => o.Mode is "Disabled" or "Http", "Recommendation:Mode должен быть Disabled или Http.")
            .Validate(o => o.TimeoutSeconds is >= 1 and <= 60, "Recommendation:TimeoutSeconds должен быть от 1 до 60.")
            .Validate(o => Uri.TryCreate(o.BaseUrl, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https",
                "Recommendation:BaseUrl должен быть HTTP(S)-адресом сервиса подбора.")
            .Validate(o => string.IsNullOrEmpty(o.ServiceToken) || o.ServiceToken.Length >= 32, "Recommendation:ServiceToken должен быть не короче 32 символов.")
            .ValidateOnStart();
        services.AddOptions<CashflowOptions>().Bind(cfg.GetSection("Cashflow"))
            .Validate(o => o.Mode is "Disabled" or "Http", "Cashflow:Mode должен быть Disabled или Http.")
            .Validate(o => o.TimeoutSeconds is >= 1 and <= 60, "Cashflow:TimeoutSeconds должен быть от 1 до 60.")
            .Validate(o => Uri.TryCreate(o.BaseUrl, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https",
                "Cashflow:BaseUrl должен быть HTTP(S)-адресом сервиса краш-теста.")
            .ValidateOnStart();
        services.AddOptions<DocumentExtractionOptions>().Bind(cfg.GetSection("DocumentExtraction"))
            .Validate(o => o.Mode is "Disabled" or "Http", "DocumentExtraction:Mode должен быть Disabled или Http.")
            .Validate(o => o.TimeoutSeconds is >= 1 and <= 300, "DocumentExtraction:TimeoutSeconds должен быть от 1 до 300.")
            .Validate(o => o.Mode == "Disabled" || Uri.TryCreate(o.BaseUrl, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https",
                "DocumentExtraction:BaseUrl должен быть HTTP(S)-адресом обработчика документов.")
            .ValidateOnStart();
        services.Configure<StorageOptions>(cfg.GetSection("Storage"));
        services.Configure<SimulatorOptions>(cfg.GetSection("Simulator"));
        services.Configure<DemoOptions>(cfg.GetSection("Demo"));
        services.Configure<PipelineOptions>(cfg.GetSection("Pipeline"));
        services.AddOptions<DecisionRules>().Bind(cfg.GetSection("Decision"))
            .Validate(r => r.LowScoreBelow < r.MediumScoreMin && r.MediumScoreMin < r.HighScoreMin && r.HighScoreMin <= 100 && r.LowScoreBelow > 0,
                "Decision: должно выполняться 0 < LowScoreBelow < MediumScoreMin < HighScoreMin ≤ 100.")
            .Validate(r => r.MaxDebtLoad is > 0 and <= 1 && r.MaxAmountToRevenue > 0, "Decision: MaxDebtLoad в (0; 1], MaxAmountToRevenue > 0.")
            .ValidateOnStart();

        services.AddSingleton(TimeProvider.System);
        services.AddSingleton(products);
        services.AddSingleton(new LoanCatalog(products.Select(p => p.ToProduct())));

        return services;
    }
}
