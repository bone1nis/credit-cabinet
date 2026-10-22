using System.Text.Json;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Demo.Dtos;
using CreditCabinet.Api.Infrastructure.Background;
using CreditCabinet.Api.Integrations.Assistant;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Api.Integrations.Stubs;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CreditCabinet.Tests.Infrastructure;

public class ResilienceTests
{
    [Fact]
    public async Task Scoring_outage_keeps_the_application_and_the_worker_finishes_it_later()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        app.Scoring.Down = true;

        var submitted = await Scenario.SubmitAsync(client);
        // заявка не потеряна и не отклонена: стоит на этапе оценки, клиенту сказано, что повторим
        Assert.Equal(ApplicationStatus.Scoring, submitted.Status);
        Assert.NotNull(submitted.Processing);
        Assert.Equal(1, submitted.Processing!.Attempts);
        Assert.Contains("Оценка риска временно недоступна", submitted.History.Last().Text);

        // пока не наступило время повтора, фон ничего не делает
        await app.WithScopeAsync(async sp => await sp.GetRequiredService<BackgroundJobs>().ResumePipelineAsync(default));
        var waiting = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.Scoring, waiting.Status);
        Assert.Equal(1, waiting.Processing!.Attempts);

        // сервис всё ещё лежит: вторая попытка, история не засоряется повторными записями
        app.Clock.Advance(TimeSpan.FromSeconds(11));
        await app.WithScopeAsync(async sp => await sp.GetRequiredService<BackgroundJobs>().ResumePipelineAsync(default));
        var second = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(2, second.Processing!.Attempts);
        Assert.Equal(submitted.History.Count, second.History.Count);
        Assert.True(second.Processing.NextAttemptAt > waiting.Processing.NextAttemptAt); // пауза растёт

        // сервис вернулся
        app.Scoring.Down = false;
        app.Clock.Advance(TimeSpan.FromMinutes(5));
        var resumed = await app.WithScopeAsync(async sp => await sp.GetRequiredService<BackgroundJobs>().ResumePipelineAsync(default));
        Assert.Equal(1, resumed);
        var done = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.ManualReview, done.Status);
        Assert.Null(done.Processing);
        Assert.Equal(64, done.Scoring!.Score);
    }

    [Fact]
    public async Task Without_ai_assistant_the_draft_comes_from_rules_and_is_labelled_so()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        var prepared = await app.WithScopeAsync(sp => sp.GetRequiredService<BackgroundJobs>().PrepareDraftsAsync(false, default));
        Assert.Equal(1, prepared);
        var analyst = await app.AnalystAsync();
        var card = await (await analyst.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal("rules", card.AiDraft!.Source);
        Assert.Equal("rules-v1", card.AiDraft.Model);
    }

    [Fact]
    public async Task Valid_llm_answer_becomes_the_draft_and_data_hints_are_added_by_us()
    {
        using var app = new TestApp(assistant: true);
        app.Assistant!.OnReview = request => new AssistantReview(
            DecisionKind.CounterOffer, 3_600_000, 48, OfferReason.Dti, [], [],
            "Предлагаем 3,6 млн на 48 месяцев: так платёж с учётом действующего кредита будет посильным.",
            ["Нагрузка выше порога"], ["Сумма велика"], [], "test-llm");
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        await app.WithScopeAsync(sp => sp.GetRequiredService<BackgroundJobs>().PrepareDraftsAsync(false, default));

        var analyst = await app.AnalystAsync();
        var card = await (await analyst.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal("llm", card.AiDraft!.Source);
        Assert.Equal("test-llm", card.AiDraft.Model);
        Assert.Equal(3_600_000, card.AiDraft.Amount);
        // в запрос к модели ушли данные заявки и результат правил
        Assert.Equal(1, app.Assistant.Calls);
    }

    [Fact]
    public async Task Invalid_llm_answer_never_reaches_the_analyst_as_a_ready_decision()
    {
        using var app = new TestApp(assistant: true);
        // модель предлагает сумму больше запрошенной — такое решение невозможно
        app.Assistant!.OnReview = _ => new AssistantReview(
            DecisionKind.CounterOffer, 9_000_000, 48, OfferReason.Dti, [], [], "Предлагаем больше, чем просили, и это хорошая идея.", [], [], [], "test-llm");
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        await app.WithScopeAsync(sp => sp.GetRequiredService<BackgroundJobs>().PrepareDraftsAsync(false, default));

        var analyst = await app.AnalystAsync();
        var card = await (await analyst.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal("rules", card.AiDraft!.Source);
        Assert.Contains(card.AiDraft.Verify, v => v.Contains("не прошёл проверку"));
    }

    [Fact]
    public async Task Failing_llm_falls_back_to_rules_with_a_visible_note()
    {
        using var app = new TestApp(assistant: true); // OnReview не задан → ассистент «лежит»
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        await app.WithScopeAsync(sp => sp.GetRequiredService<BackgroundJobs>().PrepareDraftsAsync(false, default));
        var analyst = await app.AnalystAsync();
        var card = await (await analyst.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal("rules", card.AiDraft!.Source);
        Assert.Contains("ИИ-ассистент недоступен", card.AiDraft.Verify[0]);
    }

    [Fact]
    public async Task Without_fallback_a_failing_llm_leaves_no_draft_and_counts_attempts()
    {
        using var app = new TestApp(assistant: true, settings: new() { ["Integrations:Assistant:FallbackToRules"] = "false", ["Pipeline:AiDraftMaxAttempts"] = "2" });
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        for (var i = 0; i < 4; i++)
            await app.WithScopeAsync(sp => sp.GetRequiredService<BackgroundJobs>().PrepareDraftsAsync(false, default));
        Assert.Equal(2, app.Assistant!.Calls); // после лимита попыток фон перестаёт стучаться
        var analyst = await app.AnalystAsync();
        Assert.Null((await (await analyst.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>()).AiDraft);
    }
}

public class SimulationTests
{
    [Theory]
    [InlineData(DecisionKind.Approve, false)]
    [InlineData(DecisionKind.CounterOffer, false)]
    [InlineData(DecisionKind.CounterOffer, true)]
    public async Task Simulator_endpoint_does_not_apply_an_unverified_saved_draft(DecisionKind kind, bool overdue)
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        var submitted = await Scenario.SubmitAsync(client);
        await app.WithScopeAsync(async services =>
        {
            var db = services.GetRequiredService<AppDbContext>();
            var entity = await db.Applications.SingleAsync(a => a.Id == submitted.Id);
            if (overdue) entity.SetEnrichment(entity.Enrichment! with { CreditHistory = entity.Enrichment.CreditHistory! with { CurrentOverdueDays = 91 } });
            entity.SetAiDraft(new AiDraft
            {
                Source = "llm", Recommendation = kind, Amount = overdue ? 2_000_000 : 4_000_000,
                Term = 48, OfferReason = OfferReason.Dti,
                CommentForClient = "Сохранённый черновик должен пройти независимую проверку перед решением.",
            });
            await db.SaveChangesAsync();
            return 0;
        });
        var path = $"/api/applications/{submitted.Id}";
        var before = await (await analyst.GetAsync(path)).ReadAsync<ApplicationDto>();
        var run = await (await analyst.SendAsync(HttpMethod.Post, "/api/simulator/run")).ReadAsync<SimulatorRunResponse>();
        Assert.Equal(0, run.Processed);
        var after = await (await analyst.GetAsync(path)).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.ManualReview, after.Status);
        Assert.Null(after.Offer);
        Assert.Equal(JsonSerializer.Serialize(before, TestApp.Json), JsonSerializer.Serialize(after, TestApp.Json));
    }

    [Fact]
    public async Task Analyst_simulator_takes_the_ai_draft_and_the_client_sees_the_result()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        var submitted = await Scenario.SubmitAsync(client);

        var run = await (await analyst.SendAsync(HttpMethod.Post, "/api/simulator/run")).ReadAsync<SimulatorRunResponse>();
        Assert.Equal(1, run.Processed);

        var seen = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.CounterOffer, seen.Status);
        Assert.Equal(3_600_000, seen.Offer!.Amount);
        Assert.StartsWith("Симулятор аналитика", seen.History.Last().Actor);

        // повторный запуск ничего не делает: заявка уже не в ручной проверке
        Assert.Equal(0, (await (await analyst.SendAsync(HttpMethod.Post, "/api/simulator/run")).ReadAsync<SimulatorRunResponse>()).Processed);
    }

    [Fact]
    public async Task Simulator_waits_for_a_live_analyst_and_never_overrides_a_human_decision()
    {
        using var app = new TestApp(settings: new() { ["Simulator:Enabled"] = "true", ["Simulator:DelaySeconds"] = "60" });
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        var submitted = await Scenario.SubmitAsync(client);

        await app.WithScopeAsync(async sp => { await sp.GetRequiredService<BackgroundJobs>().RunOnceAsync(default); return 0; });
        // черновик есть, но выдержка ещё не прошла — решения нет
        var waiting = await (await analyst.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.ManualReview, waiting.Status);
        Assert.NotNull(waiting.AiDraft);

        // живой аналитик решил раньше
        var decline = new DecisionRequest(DecisionKind.Decline, "Нагрузка выше допустимой для этой суммы", null, null, null, null, [DeclineReason.Dti]);
        await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/decision", decline, waiting.Version)).ReadAsync<ApplicationDto>();

        app.Clock.Advance(TimeSpan.FromMinutes(5));
        await app.WithScopeAsync(async sp => { await sp.GetRequiredService<BackgroundJobs>().RunOnceAsync(default); return 0; });
        var final = await (await analyst.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.Declined, final.Status);
        Assert.DoesNotContain(final.History, h => h.Actor.StartsWith("Симулятор"));
    }

    [Fact]
    public async Task Simulator_started_by_the_worker_after_the_delay_decides_by_itself()
    {
        using var app = new TestApp(settings: new() { ["Simulator:Enabled"] = "true", ["Simulator:DelaySeconds"] = "30" });
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        await app.WithScopeAsync(async sp => { await sp.GetRequiredService<BackgroundJobs>().RunOnceAsync(default); return 0; });
        app.Clock.Advance(TimeSpan.FromSeconds(31));
        await app.WithScopeAsync(async sp => { await sp.GetRequiredService<BackgroundJobs>().RunOnceAsync(default); return 0; });
        var seen = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.CounterOffer, seen.Status);
    }

    [Fact]
    public async Task Synthetic_flow_gives_every_kind_of_outcome_on_the_test_companies()
    {
        using var app = new TestApp();
        var analyst = await app.AnalystAsync();
        var generated = await (await analyst.SendAsync(HttpMethod.Post, "/api/simulator/generate", new GenerateRequest(7))).ReadAsync<SimulatorRunResponse>();
        Assert.Equal(7, generated.Processed);

        var queue = await (await analyst.GetAsync("/api/bank/applications")).ReadAsync<List<ApplicationDto>>();
        ApplicationDto Of(string inn) => queue.Single(a => a.Form.Inn == inn);

        // Пекарня: пограничная оценка 64 → человеку (docs/04)
        Assert.Equal(ApplicationStatus.ManualReview, Of("7701234567").Status);
        // Грин Логистик: сильные показатели, посильная сумма → одобрено автоматически
        Assert.Equal(ApplicationStatus.Approved, Of("7715432109").Status);
        Assert.StartsWith("Система", Of("7715432109").History.Last().Actor);
        // ТехСнаб: оценка хорошая, но нагрузка выше порога → другие условия
        var tech = Of("6658123450");
        Assert.Equal(ApplicationStatus.CounterOffer, tech.Status);
        Assert.True(tech.Offer!.Amount < 28_000_000);
        // Северный ветер: просрочки → низкая оценка → отказ
        var north = Of("7802345671");
        Assert.Equal(ApplicationStatus.Declined, north.Status);
        Assert.Contains(DeclineReason.LowScore, north.Decline!.Reasons);
        // стоп-факторы
        Assert.Contains(DeclineReason.BusinessAge, Of("7725987650").Decline!.Reasons);
        Assert.Contains(DeclineReason.CompanyStatus, Of("5047123456").Decline!.Reasons);
        Assert.Contains(DeclineReason.Overdue, Of("500312345678").Decline!.Reasons);

        // для каждого автоматического решения клиенту есть объяснение, а у аналитика — след правил
        foreach (var a in queue.Where(a => a.Status is ApplicationStatus.Declined or ApplicationStatus.CounterOffer or ApplicationStatus.Approved))
        {
            Assert.False(string.IsNullOrWhiteSpace(a.Decline?.Comment ?? a.Offer?.Comment));
            Assert.NotEmpty(a.DecisionTrace!);
        }
    }

    [Fact]
    public async Task Stub_scoring_is_deterministic_and_marked_as_a_stub()
    {
        var clock = new MutableClock();
        var scoring = new StubScoringClient(clock);
        var request = new ScoreRequest("7701234567", 55, 18_000_000, 0.12, 800_000, 0, "10.71", 2_000_000, 24, 12_600_000, 45_000, 0, "equipment", CompanyStatus.Active);
        var first = await scoring.ScoreAsync(request, default);
        var second = await scoring.ScoreAsync(request, default);
        Assert.Equal(78, first.Score); // пример из ТЗ
        Assert.Equal(first.Score, second.Score);
        Assert.True(first.IsStub);
        Assert.Equal("stub-rules-v0", first.ModelVersion);
        Assert.Equal(RiskLevel.Low, first.RiskLevel);
    }
}
