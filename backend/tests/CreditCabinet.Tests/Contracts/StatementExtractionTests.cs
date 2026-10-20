using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Services;

namespace CreditCabinet.Tests.Contracts;

public class StatementExtractionTests
{
    private static string Example()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "docs", "ml-examples"))) dir = dir.Parent;
        return File.ReadAllText(Path.Combine(dir!.FullName, "docs", "ml-examples", "statement.response.json"));
    }
    private sealed class Handler(string json, HttpStatusCode status = HttpStatusCode.OK) : HttpMessageHandler
    {
        public string? Bytes { get; private set; }
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Assert.Equal("/documents/statement", request.RequestUri!.AbsolutePath);
            Assert.Equal("multipart/form-data", request.Content!.Headers.ContentType!.MediaType);
            Bytes = await request.Content.ReadAsStringAsync(ct);
            return new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        }
    }
    [Fact]
    public async Task Multipart_file_and_example_are_compatible_and_missing_values_stay_null()
    {
        var handler = new Handler(Example());
        var client = new StatementExtractionHttpClient(new(handler) { BaseAddress = new("http://document-worker") });
        var result = await client.ExtractAsync(new MemoryStream(Encoding.UTF8.GetBytes("%PDF-test")), "statement.pdf", "application/pdf", default);
        Assert.Contains("%PDF-test", handler.Bytes);
        Assert.Contains("statement.pdf", handler.Bytes);
        Assert.Equal(18_000_000, result.Fields["revenue"].Value);
        Assert.Null(result.Fields["expenses"].Value);
        Assert.Equal(new DateOnly(2025, 10, 1), result.PeriodFrom);
    }
    [Theory]
    [InlineData("negative")]
    [InlineData("evidence")]
    [InlineData("short_period")]
    [InlineData("unknown_source")]
    [InlineData("bad_json")]
    public async Task Malformed_or_unsupported_values_never_become_demo_answers(string variant)
    {
        var data = JsonNode.Parse(Example())!;
        if (variant == "negative") data["fields"]!["revenue"]!["value"] = -1;
        if (variant == "evidence") data["fields"]!["revenue"]!["evidence"] = "";
        if (variant == "short_period") data["period_from"] = "2026-08-01";
        if (variant == "unknown_source") data["source"] = "demo";
        var handler = new Handler(variant == "bad_json" ? "{}" : data.ToJsonString());
        var client = new StatementExtractionHttpClient(new(handler) { BaseAddress = new("http://document-worker") });
        var error = await Assert.ThrowsAsync<ApiException>(() => client.ExtractAsync(new MemoryStream([1]), "a.pdf", "application/pdf", default));
        Assert.Equal(503, error.Status);
        Assert.Equal("extraction_unavailable", error.Code);
    }
    [Fact]
    public async Task Unreadable_document_is_a_clear_422()
    {
        var client = new StatementExtractionHttpClient(new(new Handler("{}", HttpStatusCode.UnprocessableEntity)) { BaseAddress = new("http://document-worker") });
        var error = await Assert.ThrowsAsync<ApiException>(() => client.ExtractAsync(new MemoryStream([1]), "a.pdf", "application/pdf", default));
        Assert.Equal("document_unreadable", error.Code);
        Assert.Equal(422, error.Status);
    }
}
