using CreditCabinet.Api.Data.Seeding;
using CreditCabinet.Api.Features.Applications;
using CreditCabinet.Api.Features.Applications.Assistance;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Features.Demo;
using CreditCabinet.Api.Features.Files;
using CreditCabinet.Api.Features.Chat;
using CreditCabinet.Api.Infrastructure.Background;

namespace CreditCabinet.Api.Composition;

public static class ApplicationRegistration
{
    public static IServiceCollection AddApplicationServices(this IServiceCollection services)
    {
        services.AddScoped<EnrichmentSource>();
        services.AddScoped<ApplicationPipeline>();
        services.AddScoped<ApplicationService>();
        services.AddScoped<ChatService>();
        services.AddScoped<Features.Cashflow.ApplicationCashflowService>();
        services.AddScoped<AiDraftService>();
        services.AddScoped<AnalystSimulator>();
        services.AddScoped<InsightsService>();
        services.AddScoped<FileService>();
        services.AddScoped<BackgroundJobs>();
        services.AddScoped<SyntheticApplicants>();
        services.AddScoped<DatabaseInitializer>();
        services.AddHostedService<PipelineWorker>();

        return services;
    }
}
