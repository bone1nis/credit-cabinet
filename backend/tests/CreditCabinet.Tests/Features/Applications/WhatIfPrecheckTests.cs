using System.Text.Json;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Integrations.Bureau;
using CreditCabinet.Api.Integrations.Stubs;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Features.Applications;

/// <summary>
/// Предварительная проверка черновика: после согласия клиента what-if получает сведения ЕГРЮЛ/БКИ теми же клиентами,
/// что и пайплайн, и даёт тот же исход, ничего не сохраняя. Без согласия и для несохранённых суммы/срока — прежний предварительный расчёт.
/// </summary>
public class WhatIfPrecheckTests
{
    /// <summary>БКИ со счётчиком обращений; можно «уронить».</summary>
    private sealed class CountingBureau(ICreditBureauClient inner) : ICreditBureauClient
    {
        public int Calls { get; private set; }
        public bool Down { get; set; }

        public Task<CreditHistoryRecord?> GetHistoryAsync(string inn, CancellationToken ct)
        {
            Calls++;
            return Down ? throw new MlUnavailableException("БКИ недоступно (тест)") : inner.GetHistoryAsync(inn, ct);
        }
    }

    private static CountingBureau NewBureau() => new(new StubMlServices(TimeProvider.System));

    [Fact]
    public async Task Draft_without_consent_stays_a_preview_without_external_calls()
    {
        var bureau = NewBureau();
        using var app = new TestApp(bureau: bureau);
        var client = await app.ClientAsync();
        var saved = await Save(client, Scenario.DraftOf("7715432109", consent: false));
        app.Scoring.Down = true; // Любой вызов скоринга уронит запрос.
        var preview = await WhatIf(client, saved);
        Assert.Null(preview.Scoring);
        Assert.Null(preview.Outlook);
        Assert.True(preview.NeedsAnalyst);
        Assert.Contains("Предварительный расчёт", preview.Explanation);
        Assert.Equal(0, bureau.Calls);
        await AssertUnchanged(client, saved);
    }

    [Theory]
    [InlineData("7715432109")] // «Грин Логистик» — одобрение
    [InlineData("7701234567")] // «Пекарня Восход» — ручная проверка
    [InlineData("6658123450")] // «ТехСнаб» — другие условия
    [InlineData("7802345671")] // «Северный ветер» — низкая оценка
    [InlineData("7725987650")] // «Старт Плюс» — стоп-фактор
    [InlineData("5047123456")] // «Ликвид-Сервис» — компания ликвидирована
    [InlineData("500312345678")] // ИП Ковалёв — текущая просрочка
    public async Task Consented_draft_gets_the_outcome_the_pipeline_gives_on_the_same_data(string inn)
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var draft = Scenario.DraftOf(inn);
        var saved = await Save(client, draft);
        var precheck = await WhatIf(client, saved);
        await AssertUnchanged(client, saved);

        var id = Guid.NewGuid();
        var other = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", draft, 0, "d-" + id)).ReadAsync<ApplicationDto>();
        await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/submit", null, other.Version, "s-" + id)).ReadAsync<ApplicationDto>();
        var submitted = await (await client.GetAsync($"/api/applications/{id}")).ReadAsync<ApplicationDto>();

        var expected = submitted.Status switch
        {
            ApplicationStatus.Approved => DecisionKind.Approve,
            ApplicationStatus.CounterOffer => DecisionKind.CounterOffer,
            ApplicationStatus.Declined => DecisionKind.Decline,
            ApplicationStatus.ManualReview => (DecisionKind?)null,
            _ => throw new InvalidOperationException($"Неожиданный статус {submitted.Status}"),
        };
        Assert.Equal(expected, precheck.Outlook);
        Assert.Equal(expected is null, precheck.NeedsAnalyst);
        Assert.Equal(submitted.Scoring?.Score, precheck.Scoring?.Score);
        Assert.Equal(submitted.DecisionTrace, precheck.Trace);
        if (expected == DecisionKind.CounterOffer)
        {
            Assert.Equal(submitted.Offer!.Amount, precheck.CounterAmount);
            Assert.Equal(submitted.Offer.Term, precheck.CounterTerm);
        }
        else
        {
            Assert.Null(precheck.CounterAmount);
            Assert.Null(precheck.CounterTerm);
        }
    }

    [Fact]
    public async Task Precheck_does_not_save_enrichment_scoring_version_or_history()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var saved = await Save(client, Scenario.DraftOf("7715432109"));
        var precheck = await WhatIf(client, saved);
        Assert.NotNull(precheck.Scoring);
        var after = await (await client.GetAsync($"/api/applications/{saved.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.Draft, after.Status);
        Assert.Equal(saved.Version, after.Version);
        Assert.Equal(saved.History.Count, after.History.Count);
        Assert.Null(after.Enrichment);
        Assert.Null(after.Scoring);
        Assert.Null(after.Navigator);
        await AssertUnchanged(client, saved);
    }

    [Theory]
    [InlineData(2_000_000, 24)] // и сумма, и срок отличаются от сохранённых
    [InlineData(2_400_000, 24)] // только сумма
    public async Task Unsaved_amount_or_term_keeps_the_preview_without_external_calls(long amount, int term)
    {
        var bureau = NewBureau();
        using var app = new TestApp(bureau: bureau);
        var client = await app.ClientAsync();
        var saved = await Save(client, Scenario.DraftOf("7715432109"));
        Assert.True(saved.Form.Amount != amount || saved.Form.Term != term);
        app.Scoring.Down = true;
        var preview = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{saved.Id}/what-if",
            new WhatIfRequest(amount, term))).ReadAsync<WhatIfResponse>();
        Assert.Null(preview.Scoring);
        Assert.Null(preview.Outlook);
        Assert.NotNull(preview.DebtLoad);
        Assert.Equal(0, bureau.Calls);
        await AssertUnchanged(client, saved);
    }

    [Theory]
    [InlineData("scoring")]
    [InlineData("bureau")]
    public async Task External_outage_is_not_replaced_with_a_successful_preview(string down)
    {
        var bureau = NewBureau();
        using var app = new TestApp(bureau: bureau);
        var client = await app.ClientAsync();
        var saved = await Save(client, Scenario.DraftOf("7715432109"));
        if (down == "scoring") app.Scoring.Down = true;
        else bureau.Down = true;
        var error = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{saved.Id}/what-if",
            new WhatIfRequest(saved.Form.Amount!.Value, saved.Form.Term!.Value))).ErrorAsync(503);
        Assert.Equal("service_unavailable", error.Code);
        await AssertUnchanged(client, saved);
    }

    private static async Task<ApplicationDto> Save(HttpClient client, DraftRequest request) =>
        await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{Guid.NewGuid()}/draft", request, 0)).ReadAsync<ApplicationDto>();

    private static async Task<WhatIfResponse> WhatIf(HttpClient client, ApplicationDto saved) =>
        await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{saved.Id}/what-if",
            new WhatIfRequest(saved.Form.Amount!.Value, saved.Form.Term!.Value))).ReadAsync<WhatIfResponse>();

    private static async Task AssertUnchanged(HttpClient client, ApplicationDto before)
    {
        var after = await (await client.GetAsync($"/api/applications/{before.Id}")).ReadAsync<ApplicationDto>();
        // Ставка (pricing) — проекция чтения: ответ на сохранение черновика её не содержит.
        Assert.Equal(JsonSerializer.Serialize(before with { Pricing = after.Pricing }, TestApp.Json), JsonSerializer.Serialize(after, TestApp.Json));
    }
}
