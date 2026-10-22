using CreditCabinet.Api.Data;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CreditCabinet.Tests.Features.Applications;

public class ManualDecisionTests
{
    [Theory]
    [InlineData(DecisionKind.Approve)]
    [InlineData(DecisionKind.CounterOffer)]
    public async Task Unaffordable_manual_decision_does_not_change_application_or_reserve_command_key(DecisionKind kind)
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        var submitted = await Scenario.SubmitAsync(client);
        var bad = new DecisionRequest(kind, "Проверяем условия перед применением решения",
            kind == DecisionKind.CounterOffer ? 4_000_000 : null,
            kind == DecisionKind.CounterOffer ? 48 : null, OfferReason.Dti, null, null);
        var path = $"/api/applications/{submitted.Id}/decision";
        var error = await (await analyst.SendAsync(HttpMethod.Post, path, bad, submitted.Version, "decision-key")).ErrorAsync(400);
        Assert.Equal("validation_failed", error.Code);
        Assert.Contains("Долговая нагрузка", error.Fields!["conditions"]);
        await AssertUnchanged(analyst, submitted);

        var valid = new DecisionRequest(DecisionKind.CounterOffer, "Предлагаем проверенные условия с посильным платежом",
            3_600_000, 48, OfferReason.Dti, null, null);
        var offered = await (await analyst.SendAsync(HttpMethod.Post, path, valid, submitted.Version, "decision-key")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.CounterOffer, offered.Status);
        var replay = await (await analyst.SendAsync(HttpMethod.Post, path, valid, submitted.Version, "decision-key")).ReadAsync<ApplicationDto>();
        Assert.Equal(offered.Version, replay.Version);
        Assert.Equal(offered.History.Count, replay.History.Count);
    }

    // Сценарий deploy/smoke_api.py: одобрение на запрошенных условиях допустимо при нагрузке в пределах порога.
    [Fact]
    public async Task Approval_at_requested_terms_passes_when_debt_load_is_within_the_threshold()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        var id = Guid.NewGuid();
        var draftRequest = Scenario.DraftOf();
        draftRequest = draftRequest with { Form = draftRequest.Form with { Amount = 3_500_000, Term = 60 } };
        var draft = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", draftRequest, 0)).ReadAsync<ApplicationDto>();
        var submitted = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/submit", null, draft.Version)).ReadAsync<ApplicationDto>();
        var approve = new DecisionRequest(DecisionKind.Approve, "Одобрено на запрошенных клиентом условиях.", null, null, null, null, null);
        var approved = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{id}/decision", approve, submitted.Version)).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.Approved, approved.Status);
    }

    [Fact]
    public async Task Good_payment_does_not_override_revenue_limit()
    {
        using var app = new TestApp(settings: new() { ["Decision:MaxAmountToRevenue"] = "0.1" });
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        var submitted = await Scenario.SubmitAsync(client);
        var request = new DecisionRequest(DecisionKind.CounterOffer, "Проверяем ограничение суммы относительно выручки",
            3_600_000, 48, OfferReason.Revenue, null, null);
        var error = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/decision", request, submitted.Version)).ErrorAsync(400);
        Assert.Contains("Сумма к выручке", error.Fields!["conditions"]);
        await AssertUnchanged(analyst, submitted);
    }

    [Theory]
    [InlineData("overdue", "conditions")]
    [InlineData("low_score", "conditions")]
    [InlineData("unknown_payments", "conditions")]
    [InlineData("unknown_score", "scoring")]
    [InlineData("unknown_registry", "conditions")]
    [InlineData("unknown_history", "conditions")]
    [InlineData("unknown_age", "conditions")]
    public async Task Manual_counter_offer_cannot_bypass_stops_risk_or_unknown_data(string fault, string field)
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        var submitted = await Scenario.SubmitAsync(client);
        // Синтетически моделируем проблемные сведения в ручной проверке.
        await app.WithScopeAsync(async services =>
        {
            var db = services.GetRequiredService<AppDbContext>();
            var entity = await db.Applications.SingleAsync(a => a.Id == submitted.Id);
            switch (fault)
            {
                case "overdue": entity.SetEnrichment(entity.Enrichment! with { CreditHistory = entity.Enrichment.CreditHistory! with { CurrentOverdueDays = 91 } }); break;
                case "low_score": entity.SetScoring(new ScoringSnapshot { Score = 40 }); break;
                case "unknown_payments": entity.ReplaceForm(entity.Form with { Payments = null }); break;
                case "unknown_score": db.Entry(entity).Property(a => a.Scoring).CurrentValue = null; break;
                case "unknown_registry": entity.SetEnrichment(entity.Enrichment! with { Registry = null }); break;
                case "unknown_history": entity.SetEnrichment(entity.Enrichment! with { CreditHistory = null }); break;
                case "unknown_age":
                    entity.SetEnrichment(entity.Enrichment! with { Registry = entity.Enrichment.Registry! with { RegisteredAt = "" } });
                    entity.ReplaceForm(entity.Form with { Company = entity.Form.Company! with { RegisteredAt = "" } });
                    break;
            }
            await db.SaveChangesAsync();
            return 0;
        });
        var request = new DecisionRequest(DecisionKind.CounterOffer, "Предлагаем меньшую сумму на допустимый срок",
            2_000_000, 48, OfferReason.Dti, null, null);
        var error = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/decision", request, submitted.Version)).ErrorAsync(400);
        Assert.Contains(field, error.Fields!.Keys);
        await AssertUnchanged(analyst, submitted);
    }

    private static async Task AssertUnchanged(HttpClient analyst, ApplicationDto original)
    {
        var current = await (await analyst.GetAsync($"/api/applications/{original.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.ManualReview, current.Status);
        Assert.Null(current.Offer);
        Assert.Equal(original.Version, current.Version);
        Assert.Equal(original.History.Count, current.History.Count);
    }
}
