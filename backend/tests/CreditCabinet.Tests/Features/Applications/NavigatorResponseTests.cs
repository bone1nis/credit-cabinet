using System.Net;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Features.Applications;

public class NavigatorResponseTests
{
    private sealed class FixedScorer : IScoringClient
    {
        public Task<ScoringSnapshot> ScoreAsync(ScoreRequest request, CancellationToken ct) =>
            Task.FromResult(TestData.Score(64));
    }

    private static async Task<(TestApp App, HttpClient Client, ApplicationDto Submitted, NavigatorDto Nav)> Arrange()
    {
        var app = new TestApp(scoringClient: new FixedScorer());
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        Assert.Equal(ApplicationStatus.ManualReview, submitted.Status);
        var read = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal("complete", read.Navigator!.CandidateState);
        Assert.NotEmpty(read.Navigator.Candidates);
        return (app, client, read, read.Navigator);
    }

    private static Task<HttpResponseMessage> Respond(HttpClient c, ApplicationDto a, NavigatorResponseRequest body, string key = "nr-1", int? version = null) =>
        c.SendAsync(HttpMethod.Post, $"/api/applications/{a.Id}/navigator-response", body, version ?? a.Version, key);

    [Fact]
    public async Task Selecting_a_candidate_records_the_request_without_changing_form_status_or_offer()
    {
        var (app, client, a, nav) = await Arrange();
        using var _ = app;
        var candidate = nav.Candidates[0];
        var result = await (await Respond(client, a, new(nav.Revision, "select", candidate.CandidateId, null, " Подходит "))).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.ManualReview, result.Status);
        Assert.Equal(a.Version + 1, result.Version);
        Assert.Null(result.Offer);
        Assert.Equal(a.Form.Amount, result.Form.Amount);
        Assert.Equal(a.Form.Term, result.Form.Term);
        Assert.Contains("запрос рассмотрения", result.History[^1].Text);
        var read = await (await client.GetAsync($"/api/applications/{a.Id}")).ReadAsync<ApplicationDto>();
        var response = read.Navigator!.Response!;
        Assert.Equal(("select", candidate.CandidateId, candidate.Amount, candidate.Term, "Подходит"), (response.Kind, response.CandidateId, response.Amount, response.Term, response.Comment));
        // сотрудник видит тот же ответ
        var analyst = await app.AnalystAsync();
        var staff = await (await analyst.GetAsync($"/api/applications/{a.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(candidate.CandidateId, staff.Navigator!.Response!.CandidateId);
    }

    [Fact]
    public async Task Bank_queue_marks_the_application_only_after_the_client_responds()
    {
        var (app, client, a, nav) = await Arrange();
        using var _ = app;
        var analyst = await app.AnalystAsync();
        var before = (await (await analyst.GetAsync("/api/bank/applications")).ReadAsync<List<ApplicationDto>>()).Single(x => x.Id == a.Id);
        Assert.False(before.ClientResponded);
        await Respond(client, a, new(nav.Revision, "not_suitable", null, "too_expensive", "Дорого"));
        var after = (await (await analyst.GetAsync("/api/bank/applications")).ReadAsync<List<ApplicationDto>>()).Single(x => x.Id == a.Id);
        Assert.True(after.ClientResponded);
    }

    [Fact]
    public async Task Repeated_command_with_the_same_key_does_not_record_twice()
    {
        var (app, client, a, nav) = await Arrange();
        using var _ = app;
        var body = new NavigatorResponseRequest(nav.Revision, "select", nav.Candidates[0].CandidateId, null, null);
        var first = await (await Respond(client, a, body)).ReadAsync<ApplicationDto>();
        var replay = await (await Respond(client, a, body)).ReadAsync<ApplicationDto>();
        Assert.Equal(first.Version, replay.Version);
        Assert.Equal(first.History.Count, replay.History.Count);
    }

    [Fact]
    public async Task Stale_revision_unknown_candidate_and_bad_input_are_rejected()
    {
        var (app, client, a, nav) = await Arrange();
        using var _ = app;
        var stale = await Respond(client, a, new(Guid.NewGuid(), "select", nav.Candidates[0].CandidateId, null, null), "k-stale");
        Assert.Equal("navigator_stale", (await stale.ErrorAsync(409)).Code);
        var unknown = await (await Respond(client, a, new(nav.Revision, "select", "x:lower_amount", null, null), "k-unk")).ErrorAsync(400);
        Assert.True(unknown.Fields!.ContainsKey("candidateId"));
        var noReason = await (await Respond(client, a, new(nav.Revision, "not_suitable", null, null, null), "k-nr")).ErrorAsync(400);
        Assert.True(noReason.Fields!.ContainsKey("reason"));
        var badKind = await (await Respond(client, a, new(nav.Revision, "accept_offer", null, null, null), "k-bk")).ErrorAsync(400);
        Assert.True(badKind.Fields!.ContainsKey("kind"));
        var tooLong = await (await Respond(client, a, new(nav.Revision, "not_suitable", null, "other", new string('x', 501)), "k-long")).ErrorAsync(400);
        Assert.True(tooLong.Fields!.ContainsKey("comment"));
        var read = await (await client.GetAsync($"/api/applications/{a.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(a.Version, read.Version); // отклонённые команды ничего не записали
        Assert.Null(read.Navigator!.Response);
    }

    [Fact]
    public async Task Not_suitable_records_the_structured_reason_and_can_be_replaced_by_a_later_choice()
    {
        var (app, client, a, nav) = await Arrange();
        using var _ = app;
        var first = await (await Respond(client, a, new(nav.Revision, "not_suitable", null, "need_full_amount", "Нужна вся сумма"), "k-a")).ReadAsync<ApplicationDto>();
        Assert.Contains("нужна вся сумма", first.History[^1].Text);
        var second = await (await Respond(client, first, new(nav.Revision, "select", nav.Candidates[0].CandidateId, null, null), "k-b")).ReadAsync<ApplicationDto>();
        var read = await (await client.GetAsync($"/api/applications/{a.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal("select", read.Navigator!.Response!.Kind); // последний ответ по ревизии
        Assert.Equal(second.Version, read.Version);
    }

    [Fact]
    public async Task Choice_is_impossible_after_the_application_left_manual_review()
    {
        var (app, client, a, nav) = await Arrange();
        using var _ = app;
        var analyst = await app.AnalystAsync();
        var decline = new DecisionRequest(DecisionKind.Decline, "Отказ по итогам рассмотрения заявки специалистом", null, null, null, null, [DeclineReason.LowScore]);
        var declined = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{a.Id}/decision", decline, a.Version, "d1")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.Declined, declined.Status);
        var late = await Respond(client, declined, new(nav.Revision, "select", nav.Candidates[0].CandidateId, null, null), "late");
        Assert.Equal("invalid_status", (await late.ErrorAsync(409)).Code);
    }

    [Fact]
    public async Task Other_client_gets_404_and_the_bank_cannot_use_the_client_command()
    {
        var (app, client, a, nav) = await Arrange();
        using var _ = app;
        var body = new NavigatorResponseRequest(nav.Revision, "select", nav.Candidates[0].CandidateId, null, null);
        var other = await app.LoginAsync(TestApp.OtherEmail, "other-demo");
        Assert.Equal(HttpStatusCode.NotFound, (await Respond(other, a, body, "k-o")).StatusCode);
        var analyst = await app.AnalystAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await Respond(analyst, a, body, "k-an")).StatusCode);
    }

    [Fact]
    public async Task Counter_offer_with_the_same_amount_and_a_longer_term_is_allowed_but_identical_terms_are_not()
    {
        var errors = ApplicationValidator.ValidateDecision(TestData.BakeryForm(), TestData.Equipment,
            new DecisionOutcome(DecisionKind.CounterOffer, "Тот же размер на больший срок для посильного платежа", TestData.BakeryForm().Amount, 60, OfferReason.Dti));
        Assert.DoesNotContain("amount", errors.Keys);
        var same = ApplicationValidator.ValidateDecision(TestData.BakeryForm(), TestData.Equipment,
            new DecisionOutcome(DecisionKind.CounterOffer, "Те же условия без изменений", TestData.BakeryForm().Amount, TestData.BakeryForm().Term, OfferReason.Dti));
        Assert.Contains("amount", same.Keys);
        var bigger = ApplicationValidator.ValidateDecision(TestData.BakeryForm(), TestData.Equipment,
            new DecisionOutcome(DecisionKind.CounterOffer, "Сумма больше запрошенной не допускается", TestData.BakeryForm().Amount + 100_000, 60, OfferReason.Dti));
        Assert.Contains("amount", bigger.Keys);
        await Task.CompletedTask;
    }
}
