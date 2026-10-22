using System.Text.Json;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Applications.Mapping;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CreditCabinet.Tests.Features.Applications;

public class NavigatorTests
{
    [Theory]
    [InlineData(95, "passes_checks")]
    [InlineData(70, "needs_review")]
    [InlineData(55, "needs_review")]
    [InlineData(40, "blocked")]
    public void Original_request_status_preserves_existing_risk_zones(int score, string expected)
    {
        var input = TestData.Input(score);
        input = input with { Form = input.Form with { Amount = 2_000_000 } };
        input = input with { Form = input.Form with { Term = 60 } };
        Assert.Equal(expected, DecisionEngine.Diagnose(input, new()).OriginalRequestStatus);
    }

    [Fact]
    public void Diagnosis_collects_known_stop_and_unknown_finances_without_approving()
    {
        var input = TestData.Input(95) with { CompanyStatus = CompanyStatus.Bankrupt, CurrentOverdueDays = null };
        input = input with { Form = input.Form with { Payments = null } };
        var result = DecisionEngine.Diagnose(input, new());
        Assert.Equal("blocked", result.OriginalRequestStatus);
        Assert.Contains(result.Obstacles, f => f.Code == "confirmed_stop");
        Assert.Contains(result.Obstacles, f => f.Confirmation == "unknown");
        Assert.Equal(DecisionEngine.ValidateCandidate(input, new(), input.Form.Amount!.Value, input.Form.Term!.Value),
            result.Obstacles.Select(f => f.Detail));
    }

    [Fact]
    public void Fingerprints_track_dependencies_and_preserve_history_without_exposing_details()
    {
        var app = TestData.InManualReview();
        TestData.SetKnownFacts(app);
        app.SetScoring(TestData.Score(95));
        var rules = new DecisionRules();
        app.SetNavigator(NavigatorEvaluation.Capture(app, TestData.Equipment, rules, TestData.Now));
        var first = NavigatorMapper.Project(app, TestData.Equipment, rules, TestData.Now)!;
        Assert.Equal("current", first.State);
        app.Note("test", "comment only", TestData.Now);
        Assert.Equal(JsonSerializer.Serialize(first), JsonSerializer.Serialize(NavigatorMapper.Project(app, TestData.Equipment, rules, TestData.Now)));
        rules.MaxDebtLoad = 0.2;
        Assert.Equal("stale", NavigatorMapper.Project(app, TestData.Equipment, rules, TestData.Now)!.State);
        rules.MaxDebtLoad = 0.35;
        app.ReplaceForm(app.Form with { Revenue = null });
        Assert.Equal("stale", NavigatorMapper.Project(app, TestData.Equipment, rules, TestData.Now)!.State);
        app.SetNavigator(NavigatorEvaluation.Capture(app, TestData.Equipment, rules, TestData.Now));
        Assert.Single(app.Navigator!.Previous);
        Assert.NotEqual(first.Revision, app.Navigator.Current!.Revision);
        var json = JsonSerializer.Serialize(NavigatorMapper.Project(app, TestData.Equipment, rules, TestData.Now));
        Assert.DoesNotContain("Fingerprint", json);
        Assert.DoesNotContain("Detail", json);
        Assert.DoesNotContain("0.35", json);
        Assert.Equal("stale", NavigatorMapper.Project(app, TestData.Equipment, rules, TestData.Now.AddDays(1))!.State);
    }

    [Fact]
    public async Task Detailed_get_reads_persisted_diagnosis_without_mutation_and_lists_omit_it()
    {
        using var host = new TestApp();
        var client = await host.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        var one = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        var two = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(JsonSerializer.Serialize(one, TestApp.Json), JsonSerializer.Serialize(two, TestApp.Json));
        Assert.Equal(submitted.Version, one.Version);
        Assert.NotNull(one.Navigator);
        Assert.Equal("current", one.Navigator.State);
        Assert.Contains(one.Navigator.CandidateState, new[] { "complete", "incomplete", "not_evaluated" });
        Assert.All(one.Navigator.Candidates, c => Assert.Equal("analyst", c.ReviewMode));
        var list = await (await client.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>();
        Assert.Null(Assert.Single(list).Navigator);
        var other = await host.LoginAsync(TestApp.OtherEmail, "other-demo");
        await (await other.GetAsync($"/api/applications/{submitted.Id}")).ErrorAsync(404);
        await host.WithScopeAsync(async sp =>
        {
            var db = sp.GetRequiredService<AppDbContext>();
            var app = await db.Applications.SingleAsync(a => a.Id == one.Id);
            Assert.NotNull(app.Navigator?.Current);
            app.ReplaceForm(app.Form with { Revenue = null });
            await db.SaveChangesAsync();
            return 0;
        });
        var stale = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal("stale", stale.Navigator!.State);
        Assert.Empty(stale.Navigator.Obstacles);
    }

    [Fact]
    public async Task Old_row_with_sql_null_navigator_remains_readable()
    {
        using var host = new TestApp();
        var client = await host.ClientAsync();
        var id = Guid.NewGuid();
        await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(), 0)).ReadAsync<ApplicationDto>();
        var result = await (await client.GetAsync($"/api/applications/{id}")).ReadAsync<ApplicationDto>();
        Assert.Null(result.Navigator);
        await host.WithScopeAsync(async sp =>
        {
            var db = sp.GetRequiredService<AppDbContext>();
            var row = await db.Applications.SingleAsync(a => a.Id == id);
            Assert.Null(row.Navigator);
            return 0;
        });
    }
}
