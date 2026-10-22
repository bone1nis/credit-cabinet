using CreditCabinet.Api.Data;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Infrastructure.Background;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Tests.Support;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CreditCabinet.Tests.Features.Applications;

public class IncompleteScoringTests
{
    [Theory]
    [InlineData("registry", false)]
    [InlineData("history", false)]
    [InlineData("growth", false)]
    [InlineData("registry", true)]
    public async Task Pipeline_skips_incomplete_score_clears_old_snapshot_and_preserves_known_stops(string missing, bool stop)
    {
        using var host = new TestApp();
        var client = await host.ClientAsync();
        host.Scoring.Down = true;
        var submitted = await Scenario.SubmitAsync(client);
        Assert.Equal(ApplicationStatus.Scoring, submitted.Status);
        await host.WithScopeAsync(async services =>
        {
            var db = services.GetRequiredService<AppDbContext>();
            var app = await db.Applications.SingleAsync(a => a.Id == submitted.Id);
            // Имитируем сохранённую заявку на повторе; старую оценку использовать нельзя.
            app.SetScoring(TestData.Score(99));
            if (missing == "registry") app.SetEnrichment(app.Enrichment! with { Registry = null });
            if (missing == "history") app.SetEnrichment(app.Enrichment! with { CreditHistory = null });
            if (missing == "growth") app.SetEnrichment(app.Enrichment! with { Registry = app.Enrichment.Registry! with { RevenueGrowth = null } });
            if (stop) app.SetEnrichment(app.Enrichment! with { CreditHistory = app.Enrichment.CreditHistory! with { CurrentOverdueDays = 91 } });
            await db.SaveChangesAsync();
            return 0;
        });
        host.Clock.Advance(TimeSpan.FromMinutes(5));
        await host.WithScopeAsync(services => services.GetRequiredService<BackgroundJobs>().ResumePipelineAsync(default));
        var result = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(stop ? ApplicationStatus.Declined : ApplicationStatus.ManualReview, result.Status);
        Assert.Null(result.Scoring);
        Assert.Null(result.Processing);
        Assert.Null(result.Offer);
        Assert.Contains(result.History, h => h.Text.Contains("Скоринг пропущен"));
    }
}
