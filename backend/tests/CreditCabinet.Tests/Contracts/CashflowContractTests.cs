using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Cashflow;
using CreditCabinet.Api.Features.Cashflow.Commands;
using CreditCabinet.Api.Features.Cashflow.Dtos;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Domain.Common;
using CreditCabinet.Tests.Support;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Tests.Contracts;

public class CashflowContractTests
{
    private static string Example(string name)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "docs", "ml-examples"))) dir = dir.Parent;
        return File.ReadAllText(Path.Combine(dir!.FullName, "docs", "ml-examples", name));
    }

    private static JsonElement Element(string text) => JsonSerializer.Deserialize<JsonElement>(text);

    private sealed class Recorder(string response, HttpStatusCode status = HttpStatusCode.OK) : HttpMessageHandler
    {
        public string? Body { get; private set; }
        public string? Path { get; private set; }
        public long? ContentLength { get; private set; }
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            ContentLength = request.Content!.Headers.ContentLength;
            Body = await request.Content.ReadAsStringAsync(ct);
            Path = request.RequestUri!.AbsolutePath;
            return new(status) { Content = new StringContent(response, Encoding.UTF8, "application/json") };
        }
    }

    private static CashflowService Service(HttpMessageHandler handler, string mode = "Http") => new(
        new HttpClient(handler) { BaseAddress = new Uri("http://cashflow.test/") },
        Options.Create(new CashflowOptions { Mode = mode }));

    [Fact]
    public async Task Example_request_is_not_reinterpreted_as_credit_scoring_and_response_is_validated()
    {
        var request = Example("cashflow.request.json");
        var handler = new Recorder(Example("cashflow.response.json"));
        var command = CashflowMapper.ToCommand(new CashflowRequestDto(Element(request)));
        var result = await Service(handler).AnalyzeAsync(command, default);
        Assert.Equal("/api/v1/analyze", handler.Path);
        Assert.True(handler.ContentLength > 0); // Python adapter does not accept chunked transfer.
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(request), JsonNode.Parse(handler.Body!)));
        var dto = CashflowMapper.ToDto(result);
        Assert.Equal("aggregate_estimate", dto.Analysis.GetProperty("model").GetProperty("mode").GetString());
        Assert.Equal(300000m, dto.Analysis.GetProperty("baseline").GetProperty("minimum_balance").GetDecimal());
        Assert.False(dto.Analysis.TryGetProperty("score", out _));
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("[]")]
    [InlineData("{\"opening_balance\":null}")]
    [InlineData("{\"opening_balance\":\"0\"}")]
    public void Missing_or_malformed_balance_is_not_assumed_zero(string raw)
    {
        Assert.Throws<DomainException>(() => CashflowMapper.ToCommand(new CashflowRequestDto(Element(raw))));
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("[]")]
    [InlineData("not json")]
    public async Task Broken_service_response_is_unavailable_not_a_mock(string response)
    {
        await Assert.ThrowsAsync<MlUnavailableException>(() => Service(new Recorder(response))
            .AnalyzeAsync(new CashflowCommand(Element("{\"opening_balance\":0}")), default));
    }

    [Theory]
    [InlineData("cash_gap", -1)]
    [InlineData("loan_payment", -1)]
    public async Task Invalid_numeric_range_is_rejected(string field, int value)
    {
        var response = JsonNode.Parse(Example("cashflow.response.json"))!;
        response["scenario"]![field] = value;
        await Assert.ThrowsAsync<MlUnavailableException>(() => Service(new Recorder(response.ToJsonString()))
            .AnalyzeAsync(new CashflowCommand(Element("{\"opening_balance\":0}")), default));
    }

    [Fact]
    public async Task Upstream_validation_becomes_field_error()
    {
        var handler = new Recorder("{\"error\":{\"code\":\"INVALID_INPUT\",\"message\":\"Проверьте дату\"}}", HttpStatusCode.UnprocessableEntity);
        await Assert.ThrowsAsync<DomainException>(() => Service(handler)
            .AnalyzeAsync(new CashflowCommand(Element("{\"opening_balance\":0}")), default));
    }

    [Fact]
    public async Task Endpoint_requires_login_and_disabled_service_does_not_change_applications()
    {
        using var app = new TestApp();
        using var anonymous = app.Factory.CreateClient();
        var body = new CashflowRequestDto(Element(Example("cashflow.request.json")));
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsJsonAsync("/api/cashflow/analyze", body)).StatusCode);
        using var client = await app.ClientAsync();
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await client.PostAsJsonAsync("/api/cashflow/analyze", body)).StatusCode);
        Assert.Empty(await (await client.GetAsync("/api/client/applications")).ReadAsync<List<JsonElement>>());
        // The rest of the application remains available.
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/products")).StatusCode);
    }
}
