using System.Net;
using System.Text.Json;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Integrations;

/// <summary>Обороты по счёту в Альфа-Банке (заглушка по ИНН): файл выписки 1С сохраняется как документ и разбирается тем же парсером.</summary>
public class AccountTurnoverTests
{
    private static async Task<Guid> DraftAsync(HttpClient client, string inn)
    {
        var id = Guid.NewGuid();
        await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(inn), version: 0, key: "d-" + id)).ReadAsync<ApplicationDto>();
        return id;
    }

    [Fact]
    public async Task Turnover_for_a_demo_company_becomes_a_statement_file_with_bank_origin()
    {
        using var app = new TestApp();
        using var client = await app.ClientAsync();
        var id = await DraftAsync(client, "6658123450");
        var file = await (await client.PostAsync($"/api/applications/{id}/account-turnover", null)).ReadAsync<JsonElement>();
        Assert.Equal("bank_turnover", file.GetProperty("origin").GetString());
        Assert.Equal("text/plain", file.GetProperty("mimeType").GetString());
        var result = await (await client.PostAsync($"/api/files/{file.GetProperty("id").GetString()}/extract-statement", null)).ReadAsync<JsonElement>();
        Assert.Equal(120_000_000, result.GetProperty("fields").GetProperty("revenue").GetProperty("value").GetInt64());

        // Сохранение черновика с этим документом сохраняет источник «обороты по счёту».
        var draft = Scenario.DraftOf("6658123450");
        draft.Documents["statement"] = JsonSerializer.Deserialize<AttachmentDto>(file.GetRawText(), new JsonSerializerOptions(JsonSerializerDefaults.Web)
            { Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower) } })!;
        var saved = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", draft, version: 1, key: "d2-" + id)).ReadAsync<JsonElement>();
        Assert.Equal("bank_turnover", saved.GetProperty("documents").GetProperty("statement").GetProperty("origin").GetString());
    }

    [Fact]
    public async Task Company_without_turnover_gets_an_honest_404_and_staff_has_no_access()
    {
        using var app = new TestApp();
        using var client = await app.ClientAsync();
        var id = await DraftAsync(client, "7802345671");
        var response = await client.PostAsync($"/api/applications/{id}/account-turnover", null);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Contains("Загрузите файл выписки", await response.Content.ReadAsStringAsync());
        using var analyst = await app.AnalystAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await analyst.PostAsync($"/api/applications/{id}/account-turnover", null)).StatusCode);
    }
}
