using System.Net.Http.Headers;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Features.Files.Dtos;
using CreditCabinet.Api.Infrastructure.Background;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Navigator;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CreditCabinet.Tests.Features.Applications;

/// <summary>Снимок Навигатора устаревает по дате и документам; фон пересчитывает его, не теряя ревизию, если результат тот же.</summary>
public class NavigatorRefreshTests
{
    private sealed class FixedScorer : IScoringClient
    {
        public Task<ScoringSnapshot> ScoreAsync(ScoreRequest request, CancellationToken ct) =>
            Task.FromResult(TestData.Score(64));
    }

    private static async Task<(TestApp App, HttpClient Client, ApplicationDto Application)> Arrange()
    {
        var app = new TestApp(scoringClient: new FixedScorer());
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        Assert.Equal(ApplicationStatus.ManualReview, submitted.Status);
        var read = await Read(client, submitted.Id);
        Assert.Equal("complete", read.Navigator!.CandidateState);
        Assert.NotEmpty(read.Navigator.Candidates);
        return (app, client, read);
    }

    private static async Task<ApplicationDto> Read(HttpClient client, Guid id) =>
        await (await client.GetAsync($"/api/applications/{id}")).ReadAsync<ApplicationDto>();

    private static Task<int> Refresh(TestApp app) =>
        app.WithScopeAsync(sp => sp.GetRequiredService<BackgroundJobs>().RefreshNavigatorsAsync(default));

    private static Task<HttpResponseMessage> Respond(HttpClient client, ApplicationDto a, NavigatorResponseRequest body, string key) =>
        client.SendAsync(HttpMethod.Post, $"/api/applications/{a.Id}/navigator-response", body, a.Version, key);

    [Fact]
    public async Task Next_day_snapshot_is_recomputed_keeping_revision_candidates_client_response_and_version()
    {
        var (app, client, a) = await Arrange();
        using var _ = app;
        var nav = a.Navigator!;
        var chosen = nav.Candidates[0];
        var answered = await (await Respond(client, a, new(nav.Revision, "select", chosen.CandidateId, null, "Подходит"), "nr-1")).ReadAsync<ApplicationDto>();

        var analyst = await app.AnalystAsync(); // вход до сдвига часов: токен выдаётся по бизнес-времени, а проверяется по системному
        app.Clock.Advance(TimeSpan.FromDays(1));
        var stale = await Read(client, a.Id);
        Assert.Equal("stale", stale.Navigator!.State); // устаревание по дате задумано, пока фон не пересчитал
        Assert.Empty(stale.Navigator.Candidates);

        await app.WithScopeAsync(async sp => { await sp.GetRequiredService<BackgroundJobs>().RunOnceAsync(default); return 0; });

        var fresh = await Read(client, a.Id);
        Assert.Equal("current", fresh.Navigator!.State);
        Assert.Equal("complete", fresh.Navigator.CandidateState);
        Assert.Equal(nav.Revision, fresh.Navigator.Revision);
        Assert.Equal(nav.Candidates.Select(c => c.CandidateId), fresh.Navigator.Candidates.Select(c => c.CandidateId));
        Assert.Equal(chosen.CandidateId, fresh.Navigator.Response!.CandidateId);
        Assert.Equal(answered.Version, fresh.Version); // If-Match клиента и сотрудника не ломаем
        Assert.Equal(answered.History.Count, fresh.History.Count);
        var queued = (await (await analyst.GetAsync("/api/bank/applications")).ReadAsync<List<ApplicationDto>>()).Single(x => x.Id == a.Id);
        Assert.True(queued.ClientResponded);

        // ответ по прежней ревизии снова принимается
        var again = await Respond(client, fresh, new(nav.Revision, "select", chosen.CandidateId, null, null), "nr-2");
        Assert.Equal(answered.Version + 1, (await again.ReadAsync<ApplicationDto>()).Version);

        // снимок обновлён на месте, копии в «предыдущие» не копятся
        var previous = await app.WithScopeAsync(async sp =>
            (await sp.GetRequiredService<AppDbContext>().Applications.SingleAsync(x => x.Id == a.Id)).Navigator!.Previous.Count);
        Assert.Equal(0, previous);
    }

    [Fact]
    public async Task Current_snapshot_is_left_alone()
    {
        var (app, _, _) = await Arrange();
        using var _ = app;
        Assert.Equal(0, await Refresh(app));
    }

    [Fact]
    public async Task Documents_returned_from_need_docs_make_the_snapshot_current_again()
    {
        var (app, client, a) = await Arrange();
        using var _ = app;
        var analyst = await app.AnalystAsync();
        var ask = new DecisionRequest(DecisionKind.RequestDocuments, "Нужен договор аренды цеха, чтобы проверить срок", null, null, null, [DocumentKey.Lease], null);
        var needDocs = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{a.Id}/decision", ask, a.Version)).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.NeedDocs, needDocs.Status);

        var bytes = new ByteArrayContent(System.Text.Encoding.UTF8.GetBytes("%PDF-1.4 lease"));
        bytes.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        var attachment = await (await client.PostAsync("/api/files", new MultipartFormDataContent { { bytes, "file", "lease.pdf" } })).ReadAsync<AttachmentDto>();
        var back = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{a.Id}/documents",
            new ProvideDocumentsRequest(new() { ["lease"] = attachment }), needDocs.Version)).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.ManualReview, back.Status);
        Assert.Equal("stale", (await Read(client, a.Id)).Navigator!.State); // документы изменились — отпечаток входных данных другой

        Assert.Equal(1, await Refresh(app));

        var fresh = await Read(client, a.Id);
        Assert.Equal("current", fresh.Navigator!.State);
        Assert.Equal("complete", fresh.Navigator.CandidateState);
        Assert.NotEmpty(fresh.Navigator.Candidates);
        Assert.Equal(a.Navigator!.Revision, fresh.Navigator.Revision); // документ не меняет результат проверки
        Assert.Equal(back.Version, fresh.Version);
    }

    [Fact]
    public async Task Changed_result_gets_a_new_revision_and_the_old_response_stays_in_the_data()
    {
        var (app, client, a) = await Arrange();
        using var _ = app;
        var nav = a.Navigator!;
        await Respond(client, a, new(nav.Revision, "not_suitable", null, "too_expensive", null), "nr-1");
        await app.WithScopeAsync(async sp =>
        {
            var db = sp.GetRequiredService<AppDbContext>();
            var row = await db.Applications.SingleAsync(x => x.Id == a.Id);
            row.ReplaceForm(row.Form with { Revenue = null }); // выручка стала неизвестной: диагноз другой
            await db.SaveChangesAsync();
            return 0;
        });
        Assert.Equal("stale", (await Read(client, a.Id)).Navigator!.State);

        Assert.Equal(1, await Refresh(app));

        var fresh = await Read(client, a.Id);
        Assert.Equal("current", fresh.Navigator!.State);
        Assert.NotEqual(nav.Revision, fresh.Navigator.Revision);
        Assert.Null(fresh.Navigator.Response); // ответ был на прежнюю ревизию
        Assert.False(fresh.ClientResponded);
        var stored = await app.WithScopeAsync(async sp =>
            (await sp.GetRequiredService<AppDbContext>().Applications.SingleAsync(x => x.Id == a.Id)).Navigator!);
        Assert.Single(stored.Responses);
        Assert.Equal(nav.Revision, Assert.Single(stored.Previous).Revision);
    }

    [Fact]
    public async Task Scoring_outage_keeps_the_stale_snapshot_until_it_can_be_recomputed_in_full()
    {
        var (app, client, a) = await Arrange();
        using var _ = app;
        var nav = a.Navigator!;
        await Respond(client, a, new(nav.Revision, "select", nav.Candidates[0].CandidateId, null, null), "nr-1");
        app.Clock.Advance(TimeSpan.FromDays(1));

        app.Scoring.Down = true;
        Assert.Equal(0, await Refresh(app)); // неполный снимок не заменяет полный
        Assert.Equal("stale", (await Read(client, a.Id)).Navigator!.State);

        app.Scoring.Down = false;
        Assert.Equal(1, await Refresh(app));
        var fresh = await Read(client, a.Id);
        Assert.Equal("current", fresh.Navigator!.State);
        Assert.Equal("complete", fresh.Navigator.CandidateState);
        Assert.Equal(nav.Revision, fresh.Navigator.Revision);
        Assert.NotNull(fresh.Navigator.Response);
    }

    private static ScoringSnapshot ScoreAt(DateTime at) => new()
    {
        Score = 64, RiskLevel = RiskLevel.Medium, ProbabilityOfDefault = 0.05, ModelVersion = "test", At = at,
    };

    private static NavigatorSnapshot Snapshot(DateTime scoredAt, long amount = 3_600_000, params string[] violations)
    {
        var app = TestData.InManualReview();
        TestData.SetKnownFacts(app);
        app.SetScoring(TestData.Score(64));
        return NavigatorEvaluation.Capture(app, TestData.Equipment, new DecisionRules(), scoredAt) with
        {
            CandidateRiskState = "complete",
            CandidateChecks = [new CheckedAlternative(AlternativeKind.LowerAmount, amount, 36, ScoreAt(scoredAt), violations)],
        };
    }

    [Fact]
    public void Same_published_result_ignores_calculation_time_scoring_time_revision_and_fingerprints()
    {
        var previous = Snapshot(TestData.Now);
        var fresh = Snapshot(TestData.Now.AddDays(1)) with { InputFingerprint = "other", PolicyFingerprint = "other" };
        Assert.NotEqual(previous.Revision, fresh.Revision);
        Assert.NotEqual(previous.CalculatedAt, fresh.CalculatedAt);
        Assert.True(NavigatorEvaluation.SamePublishedResult(previous, fresh));
    }

    [Fact]
    public void Different_published_result_is_not_the_same()
    {
        var previous = Snapshot(TestData.Now);
        Assert.False(NavigatorEvaluation.SamePublishedResult(previous, Snapshot(TestData.Now, amount: 3_300_000)));
        Assert.False(NavigatorEvaluation.SamePublishedResult(previous, Snapshot(TestData.Now, 3_600_000, "Платёж выше допустимого")));
        Assert.False(NavigatorEvaluation.SamePublishedResult(previous, previous with { CandidateRiskState = "incomplete", CandidateChecks = null }));
        Assert.False(NavigatorEvaluation.SamePublishedResult(previous,
            previous with { Diagnosis = new DiagnosticResult("blocked", previous.Diagnosis.Obstacles) }));
    }
}
