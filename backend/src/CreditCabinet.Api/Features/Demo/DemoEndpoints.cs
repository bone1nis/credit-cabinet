using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Data.Seeding;
using CreditCabinet.Api.Features.Auth;
using CreditCabinet.Api.Features.Demo.Dtos;
using CreditCabinet.Api.Infrastructure.Background;
using CreditCabinet.Domain.Common;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Demo;

public static class DemoEndpoints
{
    public static RouteGroupBuilder MapDemoEndpoints(this RouteGroupBuilder api)
    {
        api.MapPost("/simulator/run", async (BackgroundJobs jobs, CancellationToken ct) =>
        {
            await jobs.ResumePipelineAsync(ct);
            var decided = await jobs.RunSimulatorAsync(force: true, ct);
            return Results.Ok(new SimulatorRunResponse(decided.Count, 0, decided));
        }).RequireAuthorization(AuthPolicies.Analyst);

        api.MapPost("/simulator/generate", async (GenerateRequest? body, SyntheticApplicants generator, CancellationToken ct) =>
        {
            var count = Math.Clamp(body?.Count ?? Integrations.Stubs.TestCompanies.All.Count, 1, 20);
            var created = await generator.GenerateAsync(count, ct);
            return Results.Ok(new SimulatorRunResponse(created.Count, 0, created.Select(a => $"{a.Number}: {a.Status}").ToList()));
        }).RequireAuthorization(AuthPolicies.Analyst);

        api.MapPost("/demo/reset", async (ResetRequest? body, IOptions<DemoOptions> demo, DatabaseInitializer initializer, CancellationToken ct) =>
        {
            if (!demo.Value.AllowReset)
                throw new DomainException(DomainErrorKind.Forbidden, "Сброс демонстрационных данных отключён.");
            await initializer.ResetDemoAsync(body?.EmptyClient ?? false, ct);
            return Results.NoContent();
        }).RequireAuthorization(AuthPolicies.Any);

        return api;
    }
}
