using System.Net;
using System.Text.Json;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Pricing;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CreditCabinet.Tests.Features.Applications;

public class WhatIfPreviewTests
{
    [Theory]
    [InlineData("all", false)]
    [InlineData("revenue", false)]
    [InlineData("expenses", false)]
    [InlineData("payments", false)]
    [InlineData("debt", true)]
    [InlineData("zero_revenue", false)]
    public async Task Incomplete_finances_return_preview_without_scoring_or_saving(string missing, bool loadKnown)
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var request = Scenario.DraftOf();
        var form = request.Form!;
        form = missing switch
        {
            "all" => form with { Revenue = null, Expenses = null, Debt = null, Payments = null },
            "revenue" => form with { Revenue = null },
            "expenses" => form with { Expenses = null },
            "payments" => form with { Payments = null },
            "debt" => form with { Debt = null },
            _ => form with { Revenue = 0 },
        };
        var saved = await Save(client, request with { Form = form });
        app.Scoring.Down = true; // Любой вызов скоринга уронит запрос.
        var response = await client.SendAsync(HttpMethod.Post, $"/api/applications/{saved.Id}/what-if", new WhatIfRequest(2_000_000, 24));
        var preview = await response.ReadAsync<WhatIfResponse>();
        var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        Assert.Equal(JsonValueKind.Null, json.GetProperty("scoring").ValueKind);
        Assert.Null(preview.Scoring);
        Assert.Null(preview.Outlook);
        Assert.True(preview.NeedsAnalyst);
        Assert.Null(preview.CounterAmount);
        Assert.Null(preview.CounterTerm);
        Assert.Equal(100_817, preview.MonthlyPayment);
        Assert.Equal(loadKnown, preview.DebtLoad is not null);
        if (loadKnown)
        {
            var expected = (LoanMath.Annuity(2_000_000, 24, 0.19) + form.Payments!.Value)
                / ((form.Revenue!.Value - form.Expenses!.Value) / 12.0);
            Assert.Equal(expected, preview.DebtLoad!.Value, 10);
        }
        Assert.Contains("Предварительный расчёт", preview.Explanation);
        await AssertUnchanged(client, saved);
    }

    [Fact]
    public async Task Known_stop_is_preserved_in_preview_without_finances_or_score()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var request = Scenario.DraftOf();
        var saved = await Save(client, request with { Form = request.Form! with { Payments = null } });
        await app.WithScopeAsync(async services =>
        {
            var db = services.GetRequiredService<AppDbContext>();
            var entity = await db.Applications.SingleAsync(a => a.Id == saved.Id);
            entity.SetEnrichment(new EnrichmentSnapshot
            {
                Registry = new RegistryRecord { Status = CompanyStatus.Bankrupt, RegisteredAt = "2021-03-15" },
            });
            await db.SaveChangesAsync();
            return 0;
        });
        saved = await (await client.GetAsync($"/api/applications/{saved.Id}")).ReadAsync<ApplicationDto>();
        app.Scoring.Down = true;
        var preview = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{saved.Id}/what-if", new WhatIfRequest(2_000_000, 24))).ReadAsync<WhatIfResponse>();
        Assert.Null(preview.Scoring);
        Assert.Equal(DecisionKind.Decline, preview.Outlook);
        Assert.False(preview.NeedsAnalyst);
        Assert.Null(preview.CounterAmount);
        Assert.Null(preview.CounterTerm);
        Assert.Contains("стоп-фактор", preview.Explanation);
        Assert.NotEmpty(preview.Trace);
        await AssertUnchanged(client, saved);
    }

    [Theory]
    [InlineData(50_000_000, 24, "amount")]
    [InlineData(2_000_000, 61, "term")]
    public async Task Preview_still_validates_product_limits(long amount, int term, string field)
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var request = Scenario.DraftOf();
        var saved = await Save(client, request with { Form = request.Form! with { Revenue = null } });
        var error = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{saved.Id}/what-if", new WhatIfRequest(amount, term))).ErrorAsync(400);
        Assert.Contains(field, error.Fields!.Keys);
        await AssertUnchanged(client, saved);
    }

    [Fact]
    public async Task Full_evaluation_outage_is_not_replaced_with_successful_preview()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        var before = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        app.Scoring.Down = true;
        var error = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/what-if", new WhatIfRequest(2_000_000, 24))).ErrorAsync(503);
        Assert.Equal("service_unavailable", error.Code);
        await AssertUnchanged(client, before);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Full_finances_do_not_hide_unknown_registry_or_override_known_stop(bool knownStop)
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        await app.WithScopeAsync(async services =>
        {
            var db = services.GetRequiredService<AppDbContext>();
            var entity = await db.Applications.SingleAsync(a => a.Id == submitted.Id);
            entity.SetEnrichment(entity.Enrichment! with { Registry = null });
            entity.SetEnrichment(entity.Enrichment! with { CreditHistory = entity.Enrichment.CreditHistory! with { CurrentOverdueDays = knownStop ? 91 : 0 } });
            await db.SaveChangesAsync();
            return 0;
        });
        var before = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        app.Scoring.Down = true; // Нет источника — не обращаемся к скорингу даже при полных финансах.
        var result = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/what-if",
            new WhatIfRequest(2_000_000, 24))).ReadAsync<WhatIfResponse>();
        Assert.Null(result.Scoring);
        Assert.Equal(knownStop ? DecisionKind.Decline : (DecisionKind?)null, result.Outlook);
        Assert.Equal(!knownStop, result.NeedsAnalyst);
        Assert.Null(result.CounterAmount);
        Assert.Null(result.CounterTerm);
        await AssertUnchanged(client, before);
    }

    [Fact]
    public async Task Preview_does_not_create_an_unsaved_application_or_expose_a_foreign_draft()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var other = await app.LoginAsync(TestApp.OtherEmail, "other-demo");
        var request = new WhatIfRequest(2_000_000, 24);
        var identity = await (await client.PostAsync("/api/client/application-identity", null)).ReadAsync<JsonElement>();
        var unsavedId = identity.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NotFound,
            (await client.SendAsync(HttpMethod.Post, $"/api/applications/{unsavedId}/what-if", request)).StatusCode);
        var draft = Scenario.DraftOf();
        var saved = await Save(client, draft with { Form = draft.Form! with { Revenue = null } });
        Assert.Equal(HttpStatusCode.NotFound,
            (await other.SendAsync(HttpMethod.Post, $"/api/applications/{saved.Id}/what-if", request)).StatusCode);
    }

    private static async Task<ApplicationDto> Save(HttpClient client, DraftRequest request) =>
        await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{Guid.NewGuid()}/draft", request, 0)).ReadAsync<ApplicationDto>();

    private static async Task AssertUnchanged(HttpClient client, ApplicationDto before)
    {
        var after = await (await client.GetAsync($"/api/applications/{before.Id}")).ReadAsync<ApplicationDto>();
        // Ставка (pricing) — проекция чтения: ответ на сохранение черновика её не содержит.
        Assert.Equal(JsonSerializer.Serialize(before with { Pricing = after.Pricing }, TestApp.Json), JsonSerializer.Serialize(after, TestApp.Json));
    }
}
