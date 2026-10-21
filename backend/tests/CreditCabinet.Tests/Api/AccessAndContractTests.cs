using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CreditCabinet.Api.Contracts;
using CreditCabinet.Api.Endpoints;
using CreditCabinet.Domain;

namespace CreditCabinet.Tests.Api;

public class AccessTests
{
    [Fact]
    public async Task Catalog_and_public_credit_policy_use_configured_values_for_both_roles()
    {
        using var app = new TestApp(settings: new()
        {
            ["Decision:MaxDebtLoad"] = "0.22",
            ["LoanProducts:1:Rate"] = "0.17",
            ["LoanProducts:1:MinAmount"] = "600000",
            ["LoanProducts:1:RequiredDocuments:2"] = "reports"
        });
        var anonymous = app.Factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/credit-policy")).StatusCode);
        foreach (var actor in new[] { await app.ClientAsync(), await app.AnalystAsync() })
        {
            var policy = await (await actor.GetAsync("/api/credit-policy")).ReadAsync<CreditPolicyDto>();
            Assert.Equal(0.22, policy.MaxDebtLoad);
            var products = await (await actor.GetAsync("/api/products")).ReadAsync<List<ProductDto>>();
            var equipment = Assert.Single(products, p => p.Id == "equipment");
            Assert.Equal(0.17, equipment.Rate);
            Assert.Equal(600000, equipment.MinAmount);
            Assert.Contains(DocumentKey.Reports, equipment.RequiredDocuments);
        }
    }

    [Fact]
    public async Task Anonymous_requests_and_wrong_credentials_are_rejected_with_json_errors()
    {
        using var app = new TestApp();
        var anonymous = app.Factory.CreateClient();
        var response = await anonymous.GetAsync("/api/client/applications");
        Assert.Equal("unauthorized", (await response.ErrorAsync(401)).Code);

        var bad = await anonymous.PostAsJsonAsync("/api/auth/login", new LoginRequest(TestApp.ClientEmail, "wrong"), TestApp.Json);
        Assert.Equal("invalid_credentials", (await bad.ErrorAsync(401)).Code);
        var unknown = await anonymous.PostAsJsonAsync("/api/auth/login", new LoginRequest("nobody@demo.local", "x"), TestApp.Json);
        Assert.Equal("invalid_credentials", (await unknown.ErrorAsync(401)).Code); // не выдаём, существует ли учётная запись
    }

    [Fact]
    public async Task Server_issues_ids_with_role_checks_and_the_draft_can_be_saved_and_replayed()
    {
        using var app = new TestApp();
        var anonymous = app.Factory.CreateClient();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        foreach (var path in new[] { "/api/operations", "/api/client/application-identity" })
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsync(path, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await analyst.PostAsync("/api/client/application-identity", null)).StatusCode);

        async Task<Guid> Issue(HttpClient actor, string path)
        {
            var json = await (await actor.PostAsync(path, null)).ReadAsync<JsonElement>();
            var id = json.GetProperty("id").GetGuid();
            Assert.NotEqual(Guid.Empty, id);
            return id;
        }
        var id = await Issue(client, "/api/client/application-identity");
        var nextId = await Issue(client, "/api/client/application-identity");
        var key = await Issue(client, "/api/operations");
        var bankKey = await Issue(analyst, "/api/operations");
        Assert.Equal(4, new[] { id, nextId, key, bankKey }.Distinct().Count());
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/applications/{id}")).StatusCode);
        Assert.Empty(await (await client.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>());

        var draft = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(), 0, key.ToString())).ReadAsync<ApplicationDto>();
        var replay = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(), 0, key.ToString())).ReadAsync<ApplicationDto>();
        Assert.Equal(id, draft.Id);
        Assert.Equal(draft.Version, replay.Version);
        Assert.Single(await (await client.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>());
        Assert.Equal(HttpStatusCode.NotFound, (await analyst.GetAsync($"/api/applications/{id}")).StatusCode);
    }

    [Fact]
    public async Task Roles_are_enforced_on_both_sides()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/bank/applications")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await analyst.GetAsync("/api/client/applications")).StatusCode);

        var submitted = await Scenario.SubmitAsync(client);
        var decision = new DecisionRequest(DecisionKind.Approve, "Одобрено на запрошенных условиях", null, null, null, null, null);
        // клиент не может принять решение за банк
        Assert.Equal("forbidden", (await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/decision", decision, submitted.Version)).ErrorAsync(403)).Code);
        // аналитик не может подавать и менять заявки клиента
        Assert.Equal(HttpStatusCode.Forbidden, (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/submit", null, submitted.Version)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/offer-response", new OfferResponseRequest(OfferAnswer.Accept), submitted.Version)).StatusCode);
    }

    [Fact]
    public async Task A_client_sees_only_their_own_applications()
    {
        using var app = new TestApp();
        var mine = await app.ClientAsync();
        var other = await app.LoginAsync(TestApp.OtherEmail, "other-demo");
        var submitted = await Scenario.SubmitAsync(mine);

        Assert.Empty(await (await other.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>());
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/applications/{submitted.Id}")).StatusCode);
        // чужую заявку нельзя ни перезаписать, ни отправить, ни узнать о её существовании
        var overwrite = await other.SendAsync(HttpMethod.Put, $"/api/applications/{submitted.Id}/draft", Scenario.DraftOf(), 0);
        Assert.Equal(HttpStatusCode.NotFound, overwrite.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/submit", null, submitted.Version)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/what-if", new WhatIfRequest(1_000_000, 24))).StatusCode);

        // а своя заявка у другого клиента — отдельная
        var theirs = await Scenario.SubmitAsync(other, "7715432109");
        Assert.NotEqual(submitted.Id, theirs.Id);
        Assert.Single(await (await mine.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>());
    }

    [Fact]
    public async Task Files_of_another_client_cannot_be_downloaded_and_the_bank_reads_only_attached_files_of_submitted_applications()
    {
        using var app = new TestApp();
        var mine = await app.ClientAsync();
        var other = await app.LoginAsync(TestApp.OtherEmail, "other-demo");
        var analyst = await app.AnalystAsync();
        var content = new ByteArrayContent(System.Text.Encoding.UTF8.GetBytes("%PDF-1.4 x"));
        var file = await (await mine.PostAsync("/api/files", new MultipartFormDataContent { { content, "file", "a.pdf" } })).ReadAsync<AttachmentDto>();
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/files/{file.Id}/download-url")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await mine.GetAsync($"/api/files/{file.Id}/download-url")).StatusCode);
        // загруженный, но не отправленный в банк файл банку недоступен
        Assert.Equal(HttpStatusCode.NotFound, (await analyst.GetAsync($"/api/files/{file.Id}/download-url")).StatusCode);

        // файл в черновике тоже закрыт, после отправки заявки — открывается
        var id = Guid.NewGuid();
        var request = Scenario.DraftOf() with { Documents = new() { ["statement"] = file } };
        var draft = await (await mine.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", request, 0)).ReadAsync<ApplicationDto>();
        Assert.Equal(HttpStatusCode.NotFound, (await analyst.GetAsync($"/api/files/{file.Id}/download-url")).StatusCode);
        await (await mine.SendAsync(HttpMethod.Post, $"/api/applications/{id}/submit", null, draft.Version)).ReadAsync<ApplicationDto>();
        Assert.Equal(HttpStatusCode.OK, (await analyst.GetAsync($"/api/files/{file.Id}/download-url")).StatusCode);
    }

    [Fact]
    public async Task Companies_and_recommendations_use_the_stubs_and_validate_input()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var company = await (await client.GetAsync("/api/companies/7701234567")).ReadAsync<CompanyInfoDto>();
        Assert.Equal("ООО «Пекарня Восход»", company.Name);
        Assert.StartsWith("10.71 — ", company.Okved);
        Assert.Matches(@"^\d{2}\.\d{2}\.\d{4}$", company.RegisteredAt);
        Assert.Equal("not_found", (await (await client.GetAsync("/api/companies/7700000001")).ErrorAsync(404)).Code);
        Assert.Equal("validation_failed", (await (await client.GetAsync("/api/companies/123")).ErrorAsync(400)).Code);

        var rec = await (await client.SendAsync(HttpMethod.Post, "/api/recommend", new RecommendRequest("Хочу купить новую печь для пекарни"))).ReadAsync<RecommendResponse>();
        Assert.Equal("equipment", rec.ProductCode);
        Assert.Equal("stub", rec.Source);

        var products = await (await client.GetAsync("/api/products")).ReadAsync<List<ProductDto>>();
        Assert.Equal(["working", "equipment", "express"], products.Select(p => p.Id));
    }
}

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
        Assert.Equal(6, queue.Count); // 5 чужих заявок + прошлый кредит клиента
        Assert.Equal(
            [ApplicationStatus.ManualReview, ApplicationStatus.NeedDocs, ApplicationStatus.CounterOffer, ApplicationStatus.Approved, ApplicationStatus.Declined],
            queue.Where(a => a.Status != ApplicationStatus.Issued).OrderBy(a => a.Number).Reverse().Select(a => a.Status));
        var mine = await (await client.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>();
        Assert.Equal(ApplicationStatus.Issued, mine.Single().Status);

        await Scenario.SubmitAsync(client);
        Assert.Equal(2, (await (await client.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>()).Count);

        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(HttpMethod.Post, "/api/demo/reset", new ResetRequest(false))).StatusCode);
        Assert.Single(await (await client.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>());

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
