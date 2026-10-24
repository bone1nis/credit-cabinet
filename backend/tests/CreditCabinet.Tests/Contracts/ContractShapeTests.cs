using System.Net;
using System.Text.Json;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Demo.Dtos;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Contracts;

public class ContractShapeTests
{
    /// <summary>Защита контракта с frontend: имена и типы полей из frontend/src/entities/application/model/types.ts.</summary>
    [Fact]
    public async Task Application_json_matches_the_frontend_types()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        var json = JsonDocument.Parse(await (await client.GetAsync($"/api/applications/{submitted.Id}")).Content.ReadAsStringAsync()).RootElement;

        foreach (var name in new[] { "id", "number", "ownership", "product", "status", "version", "form", "documents", "step", "maxStep", "createdAt", "updatedAt", "history" })
            Assert.True(json.TryGetProperty(name, out _), $"нет поля {name}");
        Assert.Equal("manual_review", json.GetProperty("status").GetString());
        Assert.Equal("equipment", json.GetProperty("product").GetString());
        Assert.Equal("client", json.GetProperty("ownership").GetString());

        var form = json.GetProperty("form");
        Assert.Equal(JsonValueKind.Number, form.GetProperty("amount").ValueKind);
        Assert.Equal("registry", form.GetProperty("company").GetProperty("source").GetString());
        Assert.Equal(JsonValueKind.Object, form.GetProperty("fromStatement").ValueKind);
        Assert.True(form.GetProperty("consent").GetBoolean());

        var documents = json.GetProperty("documents");
        Assert.True(documents.TryGetProperty("invoice", out var invoice));
        Assert.Equal("application", invoice.GetProperty("origin").GetString());
        Assert.True(invoice.TryGetProperty("mimeType", out _));

        var entry = json.GetProperty("history")[0];
        Assert.Equal(JsonValueKind.Null, entry.GetProperty("from").ValueKind); // у первой записи нет предыдущего статуса
        Assert.Equal("draft", entry.GetProperty("to").GetString());
        Assert.EndsWith("Z", entry.GetProperty("at").GetString()!); // ISO 8601, UTC
    }

    [Fact]
    public async Task Draft_json_keeps_explicit_nulls_that_the_frontend_form_relies_on()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var request = Scenario.DraftOf() with { Documents = new() };
        request = request with { Form = request.Form with { Expenses = null, Company = null, Revenue = null } };
        var response = await client.SendAsync(HttpMethod.Put, $"/api/applications/{Guid.NewGuid()}/draft", request, 0);
        var form = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("form");
        // frontend отличает «не заполнено» (null) от «0» и проверяет `=== null`: поле не должно пропадать
        Assert.Equal(JsonValueKind.Null, form.GetProperty("expenses").ValueKind);
        Assert.Equal(JsonValueKind.Null, form.GetProperty("revenue").ValueKind);
        Assert.Equal(JsonValueKind.Null, form.GetProperty("company").ValueKind);
        Assert.Equal(JsonValueKind.Number, form.GetProperty("debt").ValueKind);
    }

    [Fact]
    public async Task Errors_use_the_documented_shape()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var response = await client.GetAsync($"/api/applications/{Guid.NewGuid()}");
        var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        Assert.Equal(404, (int)response.StatusCode);
        Assert.Equal("not_found", json.GetProperty("code").GetString());
        Assert.False(string.IsNullOrEmpty(json.GetProperty("message").GetString()));

        var malformed = await client.PutAsync($"/api/applications/{Guid.NewGuid()}/draft", new StringContent("{oops", System.Text.Encoding.UTF8, "application/json"));
        Assert.Equal(400, (int)malformed.StatusCode);
    }

    [Fact]
    public async Task Demo_data_is_seeded_and_can_be_reset()
    {
        using var app = new TestApp(seedDemo: true);
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();

        var queue = await (await analyst.GetAsync("/api/bank/applications")).ReadAsync<List<ApplicationDto>>();
        Assert.Equal(6, queue.Count); // 5 заявок очереди (две из них — компании клиента) + прошлый кредит клиента
        Assert.Equal(
            [ApplicationStatus.ManualReview, ApplicationStatus.NeedDocs, ApplicationStatus.CounterOffer, ApplicationStatus.Approved, ApplicationStatus.Declined],
            queue.Where(a => a.Status != ApplicationStatus.Issued).OrderBy(a => a.Number).Reverse().Select(a => a.Status));
        var mine = await (await client.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>();
        // Клиент видит заявки своей компании: прошлый кредит, заявку в ручной проверке и заявку с запросом документов.
        Assert.Equivalent(new[] { ApplicationStatus.Issued, ApplicationStatus.ManualReview, ApplicationStatus.NeedDocs }, mine.Select(a => a.Status));

        await Scenario.SubmitAsync(client);
        Assert.Equal(4, (await (await client.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>()).Count);

        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(HttpMethod.Post, "/api/demo/reset", new ResetRequest(false))).StatusCode);
        Assert.Equal(3, (await (await client.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>()).Count);

        await client.SendAsync(HttpMethod.Post, "/api/demo/reset", new ResetRequest(true));
        Assert.Empty(await (await client.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>());
        Assert.Equal(5, (await (await analyst.GetAsync("/api/bank/applications")).ReadAsync<List<ApplicationDto>>()).Count);
    }

    [Fact]
    public async Task Demo_reset_can_be_switched_off()
    {
        using var app = new TestApp(settings: new() { ["Demo:AllowReset"] = "false" });
        var client = await app.ClientAsync();
        Assert.Equal("forbidden", (await (await client.SendAsync(HttpMethod.Post, "/api/demo/reset")).ErrorAsync(403)).Code);
    }

    [Fact]
    public async Task Demo_attachments_can_be_switched_off()
    {
        using var app = new TestApp(settings: new() { ["Demo:AllowDemoAttachments"] = "false" });
        var client = await app.ClientAsync();
        var response = await client.SendAsync(HttpMethod.Put, $"/api/applications/{Guid.NewGuid()}/draft", Scenario.DraftOf(), 0);
        Assert.Equal(400, (int)response.StatusCode);
    }

    [Fact]
    public async Task Health_and_openapi_are_available_without_login()
    {
        using var app = new TestApp();
        var anonymous = app.Factory.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync("/health")).StatusCode);
        var openApi = await anonymous.GetAsync("/openapi/v1.json");
        Assert.Equal(HttpStatusCode.OK, openApi.StatusCode);
        Assert.Contains("/api/applications/{id}/decision", await openApi.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync("/swagger")).StatusCode);
    }
}
