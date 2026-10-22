using System.Text.Json;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Navigator;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CreditCabinet.Tests.Features.Applications;

public class CandidateRiskTests
{
    private sealed class RecordingScorer : IScoringClient
    {
        public List<ScoreRequest> Requests { get; } = [];
        public Func<ScoreRequest, int, ScoringSnapshot> Result { get; set; } = (_, _) => TestData.Score(95);
        public Task<ScoringSnapshot> ScoreAsync(ScoreRequest request, CancellationToken ct)
        {
            Requests.Add(request);
            return Task.FromResult(Result(request, Requests.Count));
        }
    }

    private static LoanApplication Application()
    {
        var app = TestData.Draft();
        app.ReplaceForm(app.Form with { Amount = 4_000_000 });
        TestData.SetKnownFacts(app);
        app.SetEnrichment(app.Enrichment! with { Registry = app.Enrichment.Registry! with { RevenueGrowth = 0 } });
        app.SetEnrichment(app.Enrichment! with { Registry = app.Enrichment.Registry! with { Okved = "10.71" } });
        app.SetScoring(TestData.Score(95));
        return app;
    }

    [Fact]
    public async Task Each_candidate_is_rescored_with_its_terms_and_revalidated_without_mutation()
    {
        var app = Application();
        var before = JsonSerializer.Serialize(app);
        var scorer = new RecordingScorer { Result = (_, call) => TestData.Score(call == 1 ? 30 : 95) };
        var snapshot = await NavigatorEvaluation.CaptureWithCandidateChecksAsync(app, TestData.Equipment, new(), scorer, TestData.Now, default);
        Assert.Equal("complete", snapshot.CandidateRiskState);
        Assert.Collection(snapshot.CandidateChecks!,
            smaller =>
            {
                Assert.Equal(3_100_000, smaller.Amount);
                Assert.Equal(36, smaller.Term);
                Assert.Equal(30, smaller.Scoring.Score);
                Assert.False(smaller.PassesRules);
                Assert.Contains(smaller.Violations, v => v.Contains("Оценка риска"));
            },
            longer =>
            {
                Assert.Equal(4_000_000, longer.Amount);
                Assert.Equal(60, longer.Term);
                Assert.Equal(95, longer.Scoring.Score);
                Assert.True(longer.PassesRules);
            });
        Assert.Equal(new long[] { 3_100_000, 4_000_000 }, scorer.Requests.Select(r => r.RequestedAmount));
        Assert.Equal(new[] { 36, 60 }, scorer.Requests.Select(r => r.TermMonths));
        Assert.Equal(before, JsonSerializer.Serialize(app));
    }

    [Fact]
    public async Task New_high_score_does_not_bypass_product_amount_limit()
    {
        var snapshot = await NavigatorEvaluation.CaptureWithCandidateChecksAsync(Application(),
            TestData.Equipment with { MaxAmount = 3_000_000 }, new(), new RecordingScorer(), TestData.Now, default);
        var longer = Assert.Single(snapshot.CandidateChecks!, c => c.Kind == AlternativeKind.LongerTerm);
        Assert.False(longer.PassesRules);
        Assert.Contains(longer.Violations, v => v.StartsWith("amount:"));
    }

    [Theory]
    [InlineData(55, true)]
    [InlineData(49, false)]
    public async Task Rescored_candidates_keep_existing_manual_risk_boundary(int score, bool passes)
    {
        var scorer = new RecordingScorer { Result = (_, _) => TestData.Score(score) };
        var snapshot = await NavigatorEvaluation.CaptureWithCandidateChecksAsync(Application(), TestData.Equipment,
            new(), scorer, TestData.Now, default);
        Assert.All(snapshot.CandidateChecks!, c => Assert.Equal(passes, c.PassesRules));
    }

    [Fact]
    public void Previous_snapshot_json_without_candidate_checks_remains_readable()
    {
        var snapshot = NavigatorEvaluation.Capture(Application(), TestData.Equipment, new(), TestData.Now);
        var node = System.Text.Json.Nodes.JsonNode.Parse(JsonSerializer.Serialize(snapshot, JsonColumns.Options))!.AsObject();
        node.Remove("CandidateRiskState");
        node.Remove("CandidateChecks");
        var restored = JsonSerializer.Deserialize<NavigatorSnapshot>(node.ToJsonString(), JsonColumns.Options)!;
        Assert.Equal(snapshot.Revision, restored.Revision);
        Assert.Equal("not_evaluated", restored.CandidateRiskState);
        Assert.Null(restored.CandidateChecks);
    }

    [Theory]
    [InlineData("stop")]
    [InlineData("low_score")]
    [InlineData("missing_score")]
    [InlineData("missing_history")]
    [InlineData("missing_growth")]
    [InlineData("missing_payments")]
    public async Task Blocked_or_incomplete_original_never_generates_a_passing_candidate(string kind)
    {
        var app = Application();
        switch (kind)
        {
            case "stop": app.SetEnrichment(app.Enrichment! with { Registry = app.Enrichment.Registry! with { Status = CompanyStatus.Bankrupt } }); break;
            case "low_score": app.SetScoring(TestData.Score(30)); break;
            case "missing_score": app.SetScoring(null); break;
            case "missing_history": app.SetEnrichment(app.Enrichment! with { CreditHistory = null }); break;
            case "missing_growth": app.SetEnrichment(app.Enrichment! with { Registry = app.Enrichment.Registry! with { RevenueGrowth = null } }); break;
            case "missing_payments": app.ReplaceForm(app.Form with { Payments = null }); break;
        }
        var scorer = new RecordingScorer();
        var snapshot = await NavigatorEvaluation.CaptureWithCandidateChecksAsync(app, TestData.Equipment, new(), scorer, TestData.Now, default);
        Assert.Empty(scorer.Requests);
        Assert.Equal("not_evaluated", snapshot.CandidateRiskState);
        Assert.Null(snapshot.CandidateChecks);
    }

    [Fact]
    public async Task Passing_original_never_creates_artificial_candidates()
    {
        var app = Application();
        app.ReplaceForm(app.Form with { Amount = 2_000_000 });
        var scorer = new RecordingScorer();
        var snapshot = await NavigatorEvaluation.CaptureWithCandidateChecksAsync(app, TestData.Equipment, new(), scorer, TestData.Now, default);
        Assert.Empty(scorer.Requests);
        Assert.Equal("complete", snapshot.CandidateRiskState);
        Assert.Empty(snapshot.CandidateChecks!);
    }

    [Fact]
    public async Task Failure_on_second_candidate_discards_partial_pair()
    {
        var scorer = new RecordingScorer
        {
            Result = (_, call) => call == 2 ? throw new MlUnavailableException("test outage") : TestData.Score(95),
        };
        var snapshot = await NavigatorEvaluation.CaptureWithCandidateChecksAsync(Application(), TestData.Equipment, new(), scorer, TestData.Now, default);
        Assert.Equal(2, scorer.Requests.Count);
        Assert.Equal("incomplete", snapshot.CandidateRiskState);
        Assert.Null(snapshot.CandidateChecks);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Pipeline_persists_checks_without_changing_original_score_and_publishes_only_complete_passing_candidates(bool fail)
    {
        var scorer = new RecordingScorer
        {
            Result = (_, call) => fail && call > 1 ? throw new MlUnavailableException("test outage") : TestData.Score(64),
        };
        using var host = new TestApp(scoringClient: scorer);
        var client = await host.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        Assert.Equal(ApplicationStatus.ManualReview, submitted.Status);
        Assert.Equal(64, submitted.Scoring!.Score);
        Assert.Null(submitted.Processing);
        await host.WithScopeAsync(async sp =>
        {
            var db = sp.GetRequiredService<AppDbContext>();
            var app = await db.Applications.SingleAsync(a => a.Id == submitted.Id);
            var snapshot = app.Navigator!.Current!;
            Assert.Equal(fail ? "incomplete" : "complete", snapshot.CandidateRiskState);
            if (fail) Assert.Null(snapshot.CandidateChecks);
            else Assert.Equal(2, snapshot.CandidateChecks!.Count);
            return 0;
        });
        var read = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        // Незавершённая проверка (сбой оценки варианта) кандидатов не публикует; завершённая — только прошедших все правила.
        Assert.Equal(fail ? "incomplete" : "complete", read.Navigator!.CandidateState);
        if (fail) Assert.Empty(read.Navigator.Candidates);
        Assert.True(read.Navigator.Candidates.Count <= 2);
        foreach (var c in read.Navigator.Candidates)
        {
            Assert.Equal("analyst", c.ReviewMode);
            Assert.Equal(c.Term, c.Schedule.Count);
            Assert.Equal(0m, c.Schedule[^1].Balance);
            Assert.Equal(c.Amount, c.Schedule.Sum(r => r.Principal));
            Assert.Equal(c.Schedule.Sum(r => r.Payment), c.TotalRepayment);
            Assert.False(c.Coverage.Known); // стоимость покупки не указана — покрытие неизвестно, не ноль
        }
        var json = JsonSerializer.Serialize(read.Navigator, TestApp.Json);
        Assert.DoesNotContain("candidateChecks", json);
        Assert.DoesNotContain("violations", json, StringComparison.OrdinalIgnoreCase);
    }
}
