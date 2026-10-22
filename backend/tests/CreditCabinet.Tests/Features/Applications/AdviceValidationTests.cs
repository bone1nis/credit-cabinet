using System.Text.Json;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CreditCabinet.Tests.Features.Applications;

public class AdviceValidationTests
{
    [Fact]
    public async Task Limits_fit_product_purpose_and_finances_but_do_not_promise_an_offer()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        var before = await ReadApplication(client, submitted.Id);
        var advice = await (await client.GetAsync($"/api/applications/{submitted.Id}/advice")).ReadAsync<AdviceResponse>();
        var limit = Assert.Single(advice.Limits);
        Assert.Equal("equipment", limit.Product); // цель оборудования не подходит другим продуктам
        Assert.InRange(limit.MaxAmount, 300_000, 30_000_000);
        Assert.InRange(limit.Term, 12, 60);
        var load = (limit.MonthlyPayment + submitted.Form.Payments!.Value)
            / ((submitted.Form.Revenue!.Value - submitted.Form.Expenses!.Value) / 12.0);
        Assert.True(load <= 0.35);
        Assert.True((double)limit.MaxAmount / submitted.Form.Revenue.Value <= 0.4);
        Assert.Contains("Это не оффер", advice.Summary);
        Assert.Equal(before, await ReadApplication(client, submitted.Id));
    }

    [Theory]
    [InlineData("overdue")]
    [InlineData("low_score")]
    [InlineData("unknown_score")]
    [InlineData("unknown_payments")]
    [InlineData("unknown_revenue")]
    [InlineData("unknown_expenses")]
    [InlineData("unknown_debt")]
    [InlineData("negative_flow")]
    [InlineData("unknown_registry")]
    [InlineData("unknown_history")]
    [InlineData("unknown_age")]
    public async Task Ineligible_or_unknown_data_do_not_produce_available_limits(string fault)
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        await app.WithScopeAsync(async services =>
        {
            var db = services.GetRequiredService<AppDbContext>();
            var entity = await db.Applications.SingleAsync(a => a.Id == submitted.Id);
            switch (fault)
            {
                case "overdue": entity.SetEnrichment(entity.Enrichment! with { CreditHistory = entity.Enrichment.CreditHistory! with { CurrentOverdueDays = 91 } }); break;
                case "low_score": entity.SetScoring(new ScoringSnapshot { Score = 40 }); break;
                case "unknown_score": db.Entry(entity).Property(a => a.Scoring).CurrentValue = null; break;
                case "unknown_payments": entity.ReplaceForm(entity.Form with { Payments = null }); break;
                case "unknown_revenue": entity.ReplaceForm(entity.Form with { Revenue = null }); break;
                case "unknown_expenses": entity.ReplaceForm(entity.Form with { Expenses = null }); break;
                case "unknown_debt": entity.ReplaceForm(entity.Form with { Debt = null }); break;
                case "negative_flow": entity.ReplaceForm(entity.Form with { Expenses = entity.Form.Revenue }); break;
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
        var before = await ReadApplication(client, submitted.Id);
        var advice = await (await client.GetAsync($"/api/applications/{submitted.Id}/advice")).ReadAsync<AdviceResponse>();
        Assert.Empty(advice.Limits);
        Assert.Contains("не найдено проверенных", advice.Summary);
        Assert.DoesNotContain(advice.Recommendations, r => r.Title == "Условия в норме" || r.Text.Contains("укладывается в порог"));
        Assert.Equal(before, await ReadApplication(client, submitted.Id));
    }

    [Fact]
    public async Task Independent_revenue_limit_restricts_advice_amount()
    {
        using var app = new TestApp(settings: new() { ["Decision:MaxAmountToRevenue"] = "0.1" });
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        var advice = await (await client.GetAsync($"/api/applications/{submitted.Id}/advice")).ReadAsync<AdviceResponse>();
        var limit = Assert.Single(advice.Limits);
        Assert.Equal(1_800_000, limit.MaxAmount);
        Assert.DoesNotContain(advice.Recommendations, r => r.Text.Contains("3 700 000"));
    }

    private static async Task<string> ReadApplication(HttpClient client, Guid id) =>
        JsonSerializer.Serialize(await (await client.GetAsync($"/api/applications/{id}")).ReadAsync<ApplicationDto>(), TestApp.Json);
}
