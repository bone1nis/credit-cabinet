using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Catalog.Dtos;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Integrations.Recommendation;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Tests.Support;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Tests.Integrations;

public class ProductRecommenderTests
{
    // Совпадает с продуктами из appsettings.json и с примером docs/ml-examples/recommend-catalog.request.json.
    private static readonly LoanCatalog Catalog = new(
    [
        Product("working", "Оборотный кредит", "Закупка сырья и товара", "Покрытие кассового разрыва", "Расчёты с поставщиками"),
        Product("equipment", "Кредит на оборудование", "Покупка нового оборудования", "Покупка оборудования с пробегом", "Модернизация и ремонт"),
        Product("express", "Экспресс-кредит", "Текущие расходы бизнеса", "Срочная закупка", "Другое"),
    ]);

    private static LoanProduct Product(string id, string name, params string[] purposes) =>
        new(id, name, 100_000, 1_000_000, 6, 24, 0.2, [DocumentKey.Statement], [], purposes);

    private sealed class Fake(Func<HttpRequestMessage, Task<HttpResponseMessage>> handler) : HttpMessageHandler
    {
        public string? Body { get; private set; }
        public string? Path { get; private set; }
        public string? Auth { get; private set; }
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Path = request.RequestUri!.AbsolutePath;
            Auth = request.Headers.Authorization?.ToString();
            Body = request.Content is null ? null : await request.Content.ReadAsStringAsync(ct);
            return await handler(request);
        }
    }

    private static Fake Json(string json, HttpStatusCode status = HttpStatusCode.OK) =>
        new(_ => Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") }));

    private static (FallbackProductRecommender Recommender, Fake Handler) Build(Fake handler, string mode = "Http", int timeout = 8, string token = "")
    {
        var options = Options.Create(new RecommendationOptions { Mode = mode, BaseUrl = "http://ai.test", TimeoutSeconds = timeout, ServiceToken = token });
        var http = new HttpClient(handler) { BaseAddress = new Uri("http://ai.test/") };
        return (new FallbackProductRecommender(new AiProductRecommender(http, options, Catalog), options, NullLogger<FallbackProductRecommender>.Instance), handler);
    }

    [Theory]
    [InlineData("машину купить", "equipment")]
    [InlineData("Хочу купить грузовик для доставки", "equipment")]
    [InlineData("нужен транспорт", "equipment")]
    [InlineData("купить авто", "equipment")]
    [InlineData("Купить новый станок", "equipment")]
    [InlineData("ремонт и модернизация цеха", "equipment")]
    [InlineData("пополнение оборотных средств", "working")]
    [InlineData("закупка сырья у поставщика", "working")]
    [InlineData("Нужно закрыть кассовый разрыв и пополнить склад", "working")]
    [InlineData("срочно заплатить налоги", "express")]
    public async Task Keyword_stub_finds_typical_purposes(string text, string expected)
    {
        var r = await new KeywordProductRecommender().RecommendAsync(text, default);
        Assert.Equal(expected, r.ProductCode);
        Assert.Equal("stub", r.Source);
        Assert.True(r.Confidence >= 0.5);
    }

    [Fact]
    public async Task Keyword_stub_is_unsure_for_unknown_text_and_ignores_automation()
    {
        foreach (var text in new[] { "просто хочу денег", "автоматизация отчётности" })
        {
            var r = await new KeywordProductRecommender().RecommendAsync(text, default);
            Assert.Equal("express", r.ProductCode);
            Assert.True(r.Confidence < 0.5);
        }
    }

    [Fact]
    public async Task Disabled_mode_never_calls_the_ai_service()
    {
        var (recommender, handler) = Build(Json("""{"product_code":"working","confidence":0.9,"reason":"x"}"""), mode: "Disabled");
        var r = await recommender.RecommendAsync("машину купить", default);
        Assert.Null(handler.Path);
        Assert.Equal(("equipment", "stub"), (r.ProductCode, r.Source));
    }

    [Fact]
    public async Task Ai_answer_is_used_and_request_carries_only_catalog_data()
    {
        var (recommender, handler) = Build(Json("""{"product_code":"working","confidence":0.77,"reason":"Нужны оборотные средства.","model":"x"}"""),
            token: new string('t', 32));
        var r = await recommender.RecommendAsync("машину купить", default);
        Assert.Equal(("working", 0.77, "Нужны оборотные средства", "ai"), (r.ProductCode, r.Confidence, r.Reason, r.Source));
        Assert.Equal("/recommend", handler.Path);
        Assert.Equal("Bearer " + new string('t', 32), handler.Auth);
        var sent = JsonNode.Parse(handler.Body!)!.AsObject();
        Assert.Equal("машину купить", sent["purpose_text"]!.GetValue<string>());
        sent["purpose_text"] = "Хочу купить новую печь для пекарни";
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(File.ReadAllText(ExamplePath())), sent), "Запрос не совпал с примером: " + handler.Body);
    }

    private static string ExamplePath()
    {
        var dir = AppContext.BaseDirectory;
        while (dir is not null && !Directory.Exists(Path.Combine(dir, "docs", "ml-examples"))) dir = Path.GetDirectoryName(dir);
        return Path.Combine(dir!, "docs", "ml-examples", "recommend-catalog.request.json");
    }

    [Theory]
    [InlineData("""{"product_code":"loan-of-doom","confidence":0.9,"reason":"x"}""")]
    [InlineData("""{"product_code":"working","confidence":1.5,"reason":"x"}""")]
    [InlineData("""{"product_code":"working","confidence":"high","reason":"x"}""")]
    [InlineData("""{"product_code":"working","confidence":0.5,"reason":""}""")]
    [InlineData("""{"product_code":"working","confidence":0.5}""")]
    [InlineData("""{"product_code":null,"confidence":0.5,"reason":"x"}""")]
    [InlineData("""[]""")]
    [InlineData("not json")]
    public async Task Invalid_ai_answer_falls_back_to_keywords(string body)
    {
        var (recommender, _) = Build(Json(body));
        var r = await recommender.RecommendAsync("машину купить", default);
        Assert.Equal(("equipment", "stub"), (r.ProductCode, r.Source));
    }

    [Fact]
    public async Task Too_long_reason_is_rejected()
    {
        var (recommender, _) = Build(Json($$"""{"product_code":"working","confidence":0.5,"reason":"{{new string('я', 301)}}"}"""));
        Assert.Equal("stub", (await recommender.RecommendAsync("машину купить", default)).Source);
    }

    [Fact]
    public async Task Server_error_and_network_failure_fall_back()
    {
        var (a, _) = Build(Json("{}", HttpStatusCode.InternalServerError));
        Assert.Equal("stub", (await a.RecommendAsync("машину купить", default)).Source);
        var (b, _) = Build(new Fake(_ => throw new HttpRequestException("down")));
        Assert.Equal("stub", (await b.RecommendAsync("машину купить", default)).Source);
    }

    [Fact]
    public async Task Timeout_falls_back_but_caller_cancellation_is_not_swallowed()
    {
        var (a, _) = Build(new Fake(_ => throw new TaskCanceledException()), timeout: 1);
        Assert.Equal("stub", (await a.RecommendAsync("машину купить", default)).Source);
        using var cts = new CancellationTokenSource();
        await cts.CancelAsync();
        var (b, _) = Build(new Fake(_ => throw new OperationCanceledException(cts.Token)));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => b.RecommendAsync("машину купить", cts.Token));
    }

    [Fact]
    public async Task Endpoint_uses_ai_when_enabled_and_stub_when_ai_is_broken()
    {
        var ok = Json("""{"product_code":"working","confidence":0.9,"reason":"Нужны оборотные средства"}""");
        using (var app = new TestApp(settings: new() { ["Recommendation:Mode"] = "Http", ["Recommendation:BaseUrl"] = "http://ai.test" }, recommendHandler: ok))
        {
            var client = await app.ClientAsync();
            var r = await (await client.SendAsync(HttpMethod.Post, "/api/recommend", new RecommendRequest("машину купить"))).ReadAsync<RecommendResponse>();
            Assert.Equal(("working", "ai"), (r.ProductCode, r.Source));
        }
        using (var app = new TestApp(settings: new() { ["Recommendation:Mode"] = "Http", ["Recommendation:BaseUrl"] = "http://ai.test" },
            recommendHandler: Json("""{"product_code":"nope","confidence":0.9,"reason":"x"}""")))
        {
            var client = await app.ClientAsync();
            var r = await (await client.SendAsync(HttpMethod.Post, "/api/recommend", new RecommendRequest("машину купить"))).ReadAsync<RecommendResponse>();
            Assert.Equal(("equipment", "stub"), (r.ProductCode, r.Source));
        }
    }

    [Fact]
    public void Invalid_recommendation_settings_fail_on_start()
    {
        Assert.ThrowsAny<Exception>(() => { using var app = new TestApp(settings: new() { ["Recommendation:Mode"] = "Magic" }); });
    }
}
