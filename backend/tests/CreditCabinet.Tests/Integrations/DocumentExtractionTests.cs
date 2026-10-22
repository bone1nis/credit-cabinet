using System.Net;
using CreditCabinet.Api.Common;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Integrations.Statements;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Integrations;

public class DocumentExtractionTests
{
    private sealed class Extractor : IStatementExtractor
    {
        public int Calls { get; private set; }
        public bool Down { get; set; }
        public async Task<StatementExtraction> ExtractAsync(Stream file, string name, string mimeType, CancellationToken ct)
        {
            Calls++;
            Assert.Equal("statement.pdf", name);
            Assert.Equal("application/pdf", mimeType);
            Assert.StartsWith("%PDF", await new StreamReader(file).ReadToEndAsync(ct));
            if (Down) throw new ApiException(503, "extraction_unavailable", "Не удалось прочитать документ");
            return Result();
        }
    }

    internal static StatementExtraction Result() => new("model", "test-model", new(2025, 10, 1), new(2026, 9, 30), new()
    {
        ["revenue"] = new(18_000_000, "Выручка: 18 000 000 руб.", 1, null),
        ["expenses"] = new(null, null, null, null),
        ["payments"] = new(0, "Кредитов нет", 2, null),
    }, ["Расходы не найдены"]);

    private static async Task<AttachmentDto> Upload(HttpClient client)
    {
        using var body = new MultipartFormDataContent { { new StringContent("%PDF-1.4 synthetic"), "file", "statement.pdf" } };
        return await (await client.PostAsync("/api/files", body)).ReadAsync<AttachmentDto>();
    }

    [Fact]
    public async Task Extraction_uses_saved_bytes_checks_ownership_and_does_not_change_the_draft()
    {
        var extractor = new Extractor();
        using var app = new TestApp(extractor: extractor);
        var client = await app.ClientAsync();
        var file = await Upload(client);
        var id = Guid.NewGuid();
        var draft = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(), 0)).ReadAsync<ApplicationDto>();
        var result = await (await client.PostAsync($"/api/files/{file.Id}/extract-statement", null)).ReadAsync<StatementExtraction>();
        Assert.Null(result.Fields["expenses"].Value);
        Assert.Equal(0, result.Fields["payments"].Value);
        Assert.Equal("model", result.Source);
        var after = await (await client.GetAsync($"/api/applications/{id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(draft.Version, after.Version);
        Assert.Equal(draft.Form.Expenses, after.Form.Expenses);
        Assert.Equal(draft.Status, after.Status);
        var other = await app.LoginAsync(TestApp.OtherEmail, "other-demo");
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync($"/api/files/{file.Id}/extract-statement", null)).StatusCode);
        var analyst = await app.AnalystAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await analyst.PostAsync($"/api/files/{file.Id}/extract-statement", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.Factory.CreateClient().PostAsync($"/api/files/{file.Id}/extract-statement", null)).StatusCode);
        Assert.Equal(1, extractor.Calls);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Disabled_or_down_extraction_keeps_the_file_and_manual_scenario_working(bool down)
    {
        using var app = new TestApp(extractor: down ? new Extractor { Down = true } : null);
        var client = await app.ClientAsync();
        var file = await Upload(client);
        var error = await (await client.PostAsync($"/api/files/{file.Id}/extract-statement", null)).ErrorAsync(503);
        Assert.Equal(down ? "extraction_unavailable" : "extraction_disabled", error.Code);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/files/{file.Id}/download-url")).StatusCode);
        var application = await Scenario.SubmitAsync(client);
        Assert.Equal(ApplicationStatus.ManualReview, application.Status);
    }
}
