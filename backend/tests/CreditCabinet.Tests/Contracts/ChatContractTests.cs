using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Common;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Features.Chat;
using CreditCabinet.Api.Features.Chat.Commands;
using CreditCabinet.Api.Features.Chat.Dtos;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Navigator;
using CreditCabinet.Domain.Pricing;
using CreditCabinet.Tests.Support;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Tests.Contracts;

public class ChatContractTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static string Example(string file)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "ml", "assistant"))) dir = dir.Parent;
        return File.ReadAllText(Path.Combine(dir!.FullName, "ml", "assistant", file));
    }

    private static JsonElement Element(string value) => JsonSerializer.Deserialize<JsonElement>(value);
    private static ChatContext FlowContext() => new("demo-cashflow-v1", Element(Example("examples/cashflow.request.json")).GetProperty("context").Clone());

    private sealed class Recorder : HttpMessageHandler
    {
        public int Calls { get; private set; }
        public JsonNode? Body { get; private set; }
        public long? Length { get; private set; }
        public string? Token { get; private set; }
        public Action? DuringResponse { get; set; }
        public Func<JsonNode, JsonNode>? Mutate { get; set; }
        public HttpStatusCode Status { get; set; } = HttpStatusCode.OK;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++; Length = request.Content!.Headers.ContentLength;
            Token = request.Headers.Authorization?.Parameter;
            Body = JsonNode.Parse(await request.Content.ReadAsStringAsync(cancellationToken));
            Assert.EndsWith("/api/v1/chat", request.RequestUri!.AbsolutePath);
            var context = Body!["context"]!;
            var response = JsonNode.Parse("""
                {"schema_version":"1.0","context_id":"placeholder","mode":"template","model":null,
                 "fallback_reason":"disabled","intent":"why","model_intent":null,"answer":"Объяснение результата по переданным данным.",
                 "citations":[{"path":"data_origin","value":"synthetic"}],"suggested_questions":[],"requires_human":false,
                 "warnings":["Синтетические демонстрационные данные."]}
                """)!;
            response["context_id"] = context["context_id"]!.GetValue<string>();
            response["citations"]![0]!["value"] = context["data_origin"]!.DeepClone();
            DuringResponse?.Invoke();
            return new(Status) { Content = new StringContent((Mutate?.Invoke(response) ?? response).ToJsonString(), Encoding.UTF8, "application/json") };
        }
    }

    private static ChatClient Client(Recorder handler) => new(new HttpClient(handler) { BaseAddress = new Uri("http://chat.test/") },
        Options.Create(new ChatOptions { Mode = "Http", ServiceToken = "synthetic-test-service-token-0123456789" }));

    [Fact]
    public void Python_cashflow_projection_matches_CSharp_except_server_snapshot_id()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "docs", "ml-examples"))) dir = dir.Parent;
        var analysis = Element(File.ReadAllText(Path.Combine(dir!.FullName, "docs/ml-examples/cashflow.response.json")));
        var projected = JsonNode.Parse(ChatContext.Cashflow(analysis).Payload.GetRawText())!;
        var expected = JsonNode.Parse(FlowContext().Payload.GetRawText())!;
        projected.AsObject().Remove("context_id"); expected.AsObject().Remove("context_id");
        Assert.True(JsonNode.DeepEquals(projected, expected));
    }

    [Fact]
    public void Bank_context_uses_fixed_public_copy_and_preserves_every_obstacle_group()
    {
        var app = TestData.InManualReview();
        var obstacles = new[] { "amount", "debt_load", "stop_factor", "product", "data" }
            .Select(c => new DiagnosticFinding("private-code", c, "confirmed", ["private-field"], "SECRET message threshold .35", "SECRET details" )).ToList();
        var view = new NavigatorView(Guid.NewGuid(), TestData.Now, true, "blocked", obstacles, "complete", [], null);
        var context = ChatContext.Application(app, view, new(2026, 10, 23));
        var raw = context.Payload.GetRawText();
        Assert.DoesNotContain("SECRET", raw); Assert.DoesNotContain("private", raw); Assert.DoesNotContain(".35", raw);
        Assert.Equal(5, context.Payload.GetProperty("diagnosis").GetProperty("obstacles").GetArrayLength());
        Assert.Empty(context.Payload.GetProperty("diagnosis").GetProperty("candidates").EnumerateArray());
        Assert.NotEqual(context.Id, ChatContext.Application(app, view, new(2026, 10, 24)).Id);
        var stale = ChatContext.Application(app, view with { Current = false }, new(2026, 10, 23));
        Assert.False(stale.Payload.TryGetProperty("diagnosis", out _));
    }

    [Fact]
    public void Invalid_question_history_and_browser_context_are_rejected()
    {
        Assert.Throws<DomainException>(() => ChatMapper.ToCommand(new ApplicationChatRequestDto(" ", 1)));
        Assert.Throws<DomainException>(() => ChatMapper.ToCommand(new ApplicationChatRequestDto("x", 0)));
        Assert.Throws<DomainException>(() => ChatMapper.ToCommand(new ApplicationChatRequestDto("x", 1, History: [new("id", "x", "approve")])));
        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<ApplicationChatRequestDto>("""{"question":"x","expectedVersion":1,"context":{"outcome":"approved"}}""", Json));
        Assert.Throws<ApiException>(() => ChatService.CheckContext(new ChatCommand("x", "old", []), FlowContext()));
    }

    [Fact]
    public void Human_review_keeps_alternatives_that_bank_rules_already_checked()
    {
        var app = TestData.InManualReview();
        var findings = new[] { new DiagnosticFinding("risk_review_required", "data", "confirmed", [], "private", "private") };
        var candidate = new CandidateView("checked-1", "reduce_amount", 1000000, 12, .19,
            LoanSchedule.Build(1000000, 12, .19), new CoverageResult(false, null, null, null, null, null));
        var view = new NavigatorView(Guid.NewGuid(), TestData.Now, true, "needs_review", findings, "complete", [candidate], null);
        var context = ChatContext.Application(app, view, new(2026, 10, 23)).Payload.GetProperty("diagnosis");
        Assert.Equal("review_required", context.GetProperty("obstacles")[0].GetProperty("kind").GetString());
        Assert.Single(context.GetProperty("candidates").EnumerateArray());
    }

    [Theory]
    [InlineData(ApplicationStatus.ManualReview, 1)]
    [InlineData(ApplicationStatus.CounterOffer, 0)]
    [InlineData(ApplicationStatus.NeedDocs, 0)]
    [InlineData(ApplicationStatus.Declined, 0)]
    public void Checked_alternatives_reach_the_chat_only_while_the_client_can_choose_them(ApplicationStatus status, int expected)
    {
        var app = TestData.InManualReview();
        if (status != ApplicationStatus.ManualReview) app.Advance(status, "test", "Решение", TestData.Now);
        var findings = new[] { new DiagnosticFinding("risk_review_required", "data", "confirmed", [], "private", "private") };
        var candidate = new CandidateView("checked-1", "reduce_amount", 1000000, 12, .19,
            LoanSchedule.Build(1000000, 12, .19), new CoverageResult(false, null, null, null, null, null));
        var view = new NavigatorView(Guid.NewGuid(), TestData.Now, true, "needs_review", findings, "complete", [candidate], null);
        var context = ChatContext.Application(app, view, new(2026, 10, 23)).Payload.GetProperty("diagnosis");
        Assert.Equal(expected, context.GetProperty("candidates").GetArrayLength());
        Assert.Equal(1, context.GetProperty("obstacles").GetArrayLength()); // причины остаются в любом статусе
    }

    [Fact]
    public void Generated_Python_response_passes_validator_and_maps_to_web_DTO()
    {
        var response = Element(Example("examples/cashflow.response.json"));
        ChatResponseValidator.Validate(response, FlowContext());
        var dto = ChatMapper.ToDto(new(response));
        Assert.Equal("demo-cashflow-v1", dto.ContextId);
        Assert.Equal("template", dto.Mode);
        Assert.Null(dto.ModelIntent);
        Assert.NotEmpty(dto.Citations);
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "docs", "ml-examples"))) dir = dir.Parent;
        var webExample = JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "docs/ml-examples/chat.response.json")));
        Assert.True(JsonNode.DeepEquals(webExample, JsonSerializer.SerializeToNode(dto, Json)));
    }

    [Theory]
    [InlineData("context_id", "someone-else")]
    [InlineData("mode", "approved")]
    [InlineData("intent", "approve")]
    [InlineData("answer", "")]
    public async Task Invalid_model_envelope_is_never_returned_to_the_browser(string key, string value)
    {
        var handler = new Recorder { Mutate = node => { node[key] = value; return node; } };
        await Assert.ThrowsAsync<MlUnavailableException>(() => Client(handler).AnswerAsync(new("x", null, []), FlowContext(), default));
    }

    [Fact]
    public async Task Fabricated_citation_is_rejected_and_transport_has_length_and_service_auth()
    {
        var handler = new Recorder();
        var result = await Client(handler).AnswerAsync(new("x", null, []), FlowContext(), default);
        Assert.True(handler.Length > 0); Assert.Equal("synthetic-test-service-token-0123456789", handler.Token);
        Assert.Equal("1.0", handler.Body!["schema_version"]!.GetValue<string>());
        handler.Mutate = node => { node["citations"]![0]!["value"] = "verified-real-bank"; return node; };
        await Assert.ThrowsAsync<MlUnavailableException>(() => Client(handler).AnswerAsync(new("x", null, []), FlowContext(), default));
        Assert.Equal("template", result.Response.GetProperty("mode").GetString());
    }

    [Fact]
    public async Task Endpoint_checks_ownership_and_version_before_call_and_does_not_mutate_application()
    {
        var handler = new Recorder();
        using var host = new TestApp(chatHandler: handler, settings: new() { ["Chat:Mode"] = "Http" });
        using var client = await host.ClientAsync();
        var app = await Scenario.SubmitAsync(client);
        var url = $"/api/applications/{app.Id}/assistant/chat";
        using var anonymous = host.Factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsJsonAsync(url, new ApplicationChatRequestDto("Почему?", app.Version))).StatusCode);
        using var other = await host.LoginAsync(TestApp.OtherEmail, "other-demo");
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsJsonAsync(url, new ApplicationChatRequestDto("Почему?", app.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(url, new ApplicationChatRequestDto("Почему?", app.Version + 1))).StatusCode);
        Assert.Equal(0, handler.Calls);
        var before = await (await client.GetAsync($"/api/applications/{app.Id}")).ReadAsync<ApplicationDto>();
        var reply = await (await client.PostAsJsonAsync(url, new ApplicationChatRequestDto("Почему?", before.Version))).ReadAsync<ChatResponseDto>();
        Assert.Equal("template", reply.Mode);
        var after = await (await client.GetAsync($"/api/applications/{app.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(JsonSerializer.Serialize(before, Json), JsonSerializer.Serialize(after, Json));
        Assert.DoesNotContain("ruleTrace", handler.Body!.ToJsonString());
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(url,
            new ApplicationChatRequestDto("Ещё вопрос", after.Version, "old-context"))).StatusCode);
        Assert.Equal(1, handler.Calls);
    }

    [Fact]
    public async Task Snapshot_changed_while_waiting_for_model_returns_409_not_old_answer()
    {
        var handler = new Recorder();
        using var host = new TestApp(chatHandler: handler, settings: new() { ["Chat:Mode"] = "Http" });
        using var client = await host.ClientAsync();
        var app = await Scenario.SubmitAsync(client);
        handler.DuringResponse = () => host.Clock.Advance(TimeSpan.FromDays(1));
        var response = await client.PostAsJsonAsync($"/api/applications/{app.Id}/assistant/chat", new ApplicationChatRequestDto("Почему?", app.Version));
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(1, handler.Calls);
    }

    [Fact]
    public async Task Disabled_or_unavailable_chat_does_not_replace_response_with_demo()
    {
        using var host = new TestApp();
        using var client = await host.ClientAsync();
        var app = await Scenario.SubmitAsync(client);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await client.PostAsJsonAsync($"/api/applications/{app.Id}/assistant/chat",
            new ApplicationChatRequestDto("Почему?", app.Version))).StatusCode);
        var handler = new Recorder { Status = HttpStatusCode.ServiceUnavailable };
        await Assert.ThrowsAsync<MlUnavailableException>(() => Client(handler).AnswerAsync(new("x", null, []), FlowContext(), default));
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/products")).StatusCode);
    }

    [Theory]
    [InlineData(null, false)]
    [InlineData("Disabled", false)]
    [InlineData("Http", true)]
    public async Task Status_reports_whether_the_assistant_is_enabled_by_configuration(string? mode, bool enabled)
    {
        using var app = new TestApp(settings: mode is null ? null : new() { ["Chat:Mode"] = mode });
        using var anonymous = app.Factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/assistant/status")).StatusCode);
        using var client = await app.ClientAsync();
        var status = await (await client.GetAsync("/api/assistant/status")).ReadAsync<JsonElement>();
        Assert.Equal(enabled, status.GetProperty("enabled").GetBoolean());
    }
}
