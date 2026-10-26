using CreditCabinet.Api.Integrations.AccountStatements;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Cashflow;
using CreditCabinet.Api.Features.Chat;
using CreditCabinet.Api.Integrations.Assistant;
using CreditCabinet.Api.Integrations.Bureau;
using CreditCabinet.Api.Integrations.Http;
using CreditCabinet.Api.Integrations.Recommendation;
using CreditCabinet.Api.Integrations.Registry;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Api.Integrations.Statements;
using CreditCabinet.Api.Integrations.Stubs;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CreditCabinet.Api.Composition;

public static class IntegrationRegistration
{
    /// <summary>Интеграции: заглушки или настоящие ML-сервисы (режим Http), ассистент и извлечение из выписки.</summary>
    public static IServiceCollection AddIntegrations(this IServiceCollection services, IConfiguration cfg)
    {
        var integrations = cfg.GetSection("Integrations").Get<IntegrationsOptions>() ?? new();
        var extraction = cfg.GetSection("DocumentExtraction").Get<DocumentExtractionOptions>() ?? new();
        var cashflow = cfg.GetSection("Cashflow").Get<CashflowOptions>() ?? new();
        var chat = cfg.GetSection("Chat").Get<ChatOptions>() ?? new();
        services.AddHttpClient<ChatClient>(c =>
        {
            c.BaseAddress = new Uri(chat.BaseUrl.TrimEnd('/') + "/");
            c.Timeout = Timeout.InfiniteTimeSpan; // linked deadline also covers reading the body
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
        var recommendation = cfg.GetSection("Recommendation").Get<RecommendationOptions>() ?? new();
        services.AddHttpClient<AiProductRecommender>(c =>
        {
            c.BaseAddress = new Uri(recommendation.BaseUrl.TrimEnd('/') + "/");
            c.Timeout = Timeout.InfiniteTimeSpan; // дедлайн — в самом клиенте
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
        services.AddHttpClient<CashflowService>(c =>
        {
            c.BaseAddress = new Uri(cashflow.BaseUrl.TrimEnd('/') + "/");
            c.Timeout = TimeSpan.FromSeconds(cashflow.TimeoutSeconds);
        });

        if (integrations.Mode.Equals("Http", StringComparison.OrdinalIgnoreCase))
        {
            services.AddHttpClient<MlServicesHttpClient>(c =>
            {
                c.BaseAddress = new Uri(integrations.Services.BaseUrl);
                c.Timeout = TimeSpan.FromSeconds(integrations.Services.TimeoutSeconds);
            });
            services.AddTransient<IRegistryClient>(sp => sp.GetRequiredService<MlServicesHttpClient>());
            services.AddTransient<ICreditBureauClient>(sp => sp.GetRequiredService<MlServicesHttpClient>());
            services.AddTransient<IProductRecommender>(sp => sp.GetRequiredService<MlServicesHttpClient>());
            services.AddHttpClient<ScoringHttpClient>(c =>
            {
                c.BaseAddress = new Uri(integrations.Scoring.BaseUrl);
                c.Timeout = TimeSpan.FromSeconds(integrations.Scoring.TimeoutSeconds);
            });
            services.AddTransient<IScoringClient>(sp => sp.GetRequiredService<ScoringHttpClient>());
            services.AddHttpClient<IAccountStatementClient, HttpAccountStatementClient>(c =>
            {
                c.BaseAddress = new Uri(integrations.Services.BaseUrl.TrimEnd('/') + "/");
                c.Timeout = TimeSpan.FromSeconds(Math.Max(integrations.Services.TimeoutSeconds, 10));
            });
        }
        else
        {
            services.AddSingleton<StubMlServices>();
            services.AddSingleton<IRegistryClient>(sp => sp.GetRequiredService<StubMlServices>());
            services.AddSingleton<ICreditBureauClient>(sp => sp.GetRequiredService<StubMlServices>());
            services.AddSingleton<IProductRecommender>(sp => sp.GetRequiredService<StubMlServices>());
            services.AddSingleton<IScoringClient, StubScoringClient>();
            services.AddSingleton<IAccountStatementClient, StubAccountStatementClient>();
        }

        // Свободный текст цели: при Recommendation:Mode=Http — ИИ с откатом на ключевые слова; иначе прежний провайдер Integrations.
        if (recommendation.Mode == "Http")
        {
            services.RemoveAll<IProductRecommender>();
            services.AddTransient<IProductRecommender, FallbackProductRecommender>();
        }

        if (integrations.Assistant.Mode.Equals("Http", StringComparison.OrdinalIgnoreCase))
        {
            services.AddHttpClient<AssistantHttpClient>(c =>
            {
                c.BaseAddress = new Uri(integrations.Assistant.BaseUrl);
                c.Timeout = TimeSpan.FromSeconds(integrations.Assistant.TimeoutSeconds);
            });
            services.AddTransient<IAnalystAssistant>(sp => sp.GetRequiredService<AssistantHttpClient>());
        }
        else services.AddSingleton<IAnalystAssistant, DisabledAssistant>();

        if (extraction.Mode == "Http")
        {
            services.AddHttpClient<StatementExtractionHttpClient>(c =>
            {
                c.BaseAddress = new Uri(extraction.BaseUrl);
                c.Timeout = TimeSpan.FromSeconds(extraction.TimeoutSeconds);
            });
            services.AddTransient<IStatementExtractor>(sp => new FormatAwareStatementExtractor(sp.GetRequiredService<StatementExtractionHttpClient>()));
        }
        else services.AddSingleton<IStatementExtractor>(new FormatAwareStatementExtractor(new DisabledStatementExtractor()));

        return services;
    }
}
