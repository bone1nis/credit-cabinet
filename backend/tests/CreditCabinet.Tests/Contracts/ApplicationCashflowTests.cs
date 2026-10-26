using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Contracts;

/// <summary>Стресс-тест по заявке: вход ML собирает backend из выписки заявки и анкеты; клиент передаёт только сценарий.</summary>
public class ApplicationCashflowTests
{
    private static string Root()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "demo-documents"))) dir = dir.Parent;
        return dir!.FullName;
    }

    private sealed class Ml(HttpStatusCode status = HttpStatusCode.OK) : HttpMessageHandler
    {
        public List<JsonNode> Requests { get; } = [];
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(JsonNode.Parse(await request.Content!.ReadAsStringAsync(ct))!);
            var body = File.ReadAllText(Path.Combine(Root(), "docs", "ml-examples", "cashflow.response.json"));
            return new(status) { Content = new StringContent(status == HttpStatusCode.OK ? body : "{}", Encoding.UTF8, "application/json") };
        }
    }

    private static async Task<Guid> DraftAsync(HttpClient client, bool realStatement)
    {
        var request = Scenario.DraftOf();
        if (realStatement)
        {
            var bytes = File.ReadAllBytes(Path.Combine(Root(), "demo-documents", "Выписка_1С_Пекарня_Восход.txt"));
            using var content = new MultipartFormDataContent { { new ByteArrayContent(bytes), "file", "statement.txt" } };
            var file = await (await client.PostAsync("/api/files", content)).ReadAsync<AttachmentDto>();
            request.Documents["statement"] = file with { Origin = AttachmentOrigin.StatementAutofill };
        }
        var id = Guid.NewGuid();
        await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", request, version: 0, key: "d-" + id)).ReadAsync<ApplicationDto>();
        return id;
    }

    [Fact]
    public async Task Ml_input_is_built_from_statement_operations_with_the_same_rate_as_what_if()
    {
        var ml = new Ml();
        using var app = new TestApp(settings: new() { ["Cashflow:Mode"] = "Http" }, cashflowHandler: ml);
        using var client = await app.ClientAsync();
        var id = await DraftAsync(client, realStatement: true);

        var result = await (await client.PostAsJsonAsync($"/api/applications/{id}/cashflow", new { revenueDropPct = 20, expensesGrowthPct = 10, clientDelayDays = 15 })).ReadAsync<JsonElement>();
        Assert.Equal("statement", result.GetProperty("source").GetString());
        Assert.Equal(2, ml.Requests.Count); // с кредитом и без кредита

        var input = ml.Requests[0];
        var categories = input["transactions"]!.AsArray().Select(t => (string)t!["category"]!).Distinct().ToHashSet();
        Assert.Subset(new HashSet<string> { "revenue", "salary", "rent", "purchases", "tax", "other_expense" }, categories);
        Assert.DoesNotContain("own_transfer", categories);
        Assert.DoesNotContain("loan_payment", categories);
        Assert.DoesNotContain("owner_withdrawal", categories);
        Assert.Equal(150_000m, (decimal)input["opening_balance"]!);
        Assert.Equal("2025-10-01", (string)input["history_start"]!);
        Assert.Equal("2026-09-30", (string)input["as_of_date"]!);
        Assert.Equal(45_000m, (decimal)input["existing_monthly_payment"]!);
        Assert.Equal("synthetic", (string)input["data_origin"]!);
        Assert.Equal((20, 10, 10, 15), ((int)input["scenario"]!["revenue_drop_pct"]!, (int)input["scenario"]!["rent_growth_pct"]!,
            (int)input["scenario"]!["purchases_growth_pct"]!, (int)input["scenario"]!["client_delay_days"]!));
        Assert.Equal(4_500_000m, (decimal)input["loan"]!["amount"]!);
        Assert.Equal(0m, (decimal)ml.Requests[1]["loan"]!["amount"]!);

        // Платёж и ставка — те же, что в «Ваша заявка» (what-if по сумме и сроку анкеты), а не ставка каталога.
        var whatIf = await (await client.PostAsJsonAsync($"/api/applications/{id}/what-if", new { amount = 4_500_000, term = 36 })).ReadAsync<JsonElement>();
        Assert.Equal(whatIf.GetProperty("monthlyPayment").GetDouble(), result.GetProperty("monthlyPayment").GetDouble());
        Assert.Equal(whatIf.GetProperty("pricing").GetProperty("rate").GetDouble() * 100, (double)input["loan"]!["annual_rate_pct"]!, 3);
    }

    [Fact]
    public async Task Field_values_from_the_screen_override_saved_form_and_rescale_statement_operations()
    {
        var ml = new Ml();
        using var app = new TestApp(settings: new() { ["Cashflow:Mode"] = "Http" }, cashflowHandler: ml);
        using var client = await app.ClientAsync();
        var id = await DraftAsync(client, realStatement: true);

        static decimal Sum(JsonNode input, string direction) => input["transactions"]!.AsArray()
            .Where(t => (string)t!["direction"]! == direction).Sum(t => (decimal)t!["amount"]!);
        await client.PostAsJsonAsync($"/api/applications/{id}/cashflow", new { revenue = 18_000_000, expenses = 12_600_000 });
        await client.PostAsJsonAsync($"/api/applications/{id}/cashflow", new { revenue = 36_000_000, expenses = 12_600_000, payments = 90_000 });
        var (before, after) = (ml.Requests[0], ml.Requests[2]);
        Assert.Equal(2m, Math.Round(Sum(after, "income") / Sum(before, "income"), 3));
        Assert.Equal(Sum(before, "expense"), Sum(after, "expense"));
        Assert.Equal(90_000m, (decimal)after["existing_monthly_payment"]!);

        // Без выписки — годовые значения с экрана, даже если черновик ещё хранит другие.
        var draft = await DraftAsync(client, realStatement: false);
        await client.PostAsJsonAsync($"/api/applications/{draft}/cashflow", new { revenue = 24_000_000, expenses = 12_000_000 });
        Assert.Equal(2_000_000m, (decimal)ml.Requests[4]["monthly_aggregates"]!["income"]!);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync($"/api/applications/{draft}/cashflow", new { revenue = -1 })).StatusCode);
    }

    [Fact]
    public async Task Without_statement_it_is_an_annual_figures_estimate_and_ml_failure_is_503()
    {
        using var down = new TestApp(settings: new() { ["Cashflow:Mode"] = "Http" }, cashflowHandler: new Ml(HttpStatusCode.ServiceUnavailable));
        using var client = await down.ClientAsync();
        var id = await DraftAsync(client, realStatement: false);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await client.PostAsJsonAsync($"/api/applications/{id}/cashflow", new { })).StatusCode);

        var ml = new Ml();
        using var app = new TestApp(settings: new() { ["Cashflow:Mode"] = "Http" }, cashflowHandler: ml);
        using var owner = await app.ClientAsync();
        var draft = await DraftAsync(owner, realStatement: false);
        var result = await (await owner.PostAsJsonAsync($"/api/applications/{draft}/cashflow", new { })).ReadAsync<JsonElement>();
        Assert.Equal("form_aggregates", result.GetProperty("source").GetString());
        Assert.NotNull(ml.Requests[0]["monthly_aggregates"]);
        Assert.Null(ml.Requests[0]["transactions"]);
        // Сотруднику банка стресс-тест клиента недоступен.
        using var analyst = await app.AnalystAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await analyst.PostAsJsonAsync($"/api/applications/{draft}/cashflow", new { })).StatusCode);
    }
}
