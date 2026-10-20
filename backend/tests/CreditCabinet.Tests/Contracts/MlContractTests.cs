using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Integrations.Http;
using CreditCabinet.Domain;

namespace CreditCabinet.Tests.Contracts;

/// <summary>
/// Контракт backend ↔ ML (docs/ml-contract.md) проверяется на примерах из docs/ml-examples:
/// то, что backend отправляет, совпадает с примером запроса, а пример ответа разбирается без ошибок.
/// ML-команда может прогнать те же файлы против своих сервисов.
/// </summary>
public class MlContractTests
{
    private static string Examples
    {
        get
        {
            var dir = new DirectoryInfo(AppContext.BaseDirectory);
            while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "docs", "ml-examples"))) dir = dir.Parent;
            return dir is null
                ? throw new DirectoryNotFoundException("Не найдена папка docs/ml-examples")
                : Path.Combine(dir.FullName, "docs", "ml-examples");
        }
    }

    private static string Read(string name) => File.ReadAllText(Path.Combine(Examples, name), Encoding.UTF8);

    private sealed class Recorder(string? responseJson, HttpStatusCode status = HttpStatusCode.OK) : HttpMessageHandler
    {
        public string? Path { get; private set; }
        public string? Body { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Path = request.RequestUri!.AbsolutePath;
            Body = request.Content is null ? null : await request.Content.ReadAsStringAsync(ct);
            return new HttpResponseMessage(status)
            {
                Content = new StringContent(responseJson ?? "", Encoding.UTF8, "application/json"),
            };
        }
    }

    private static HttpClient ClientOf(Recorder handler) => new(handler) { BaseAddress = new Uri("http://ml.test") };

    private static void AssertSameJson(string expected, string? actual) =>
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(expected), JsonNode.Parse(actual!)),
            $"Запрос backend не совпал с примером.\nОжидали: {expected}\nОтправили: {actual}");

    [Fact]
    public async Task Company_example_is_parsed()
    {
        var handler = new Recorder(Read("company.response.json"));
        var company = await new MlServicesHttpClient(ClientOf(handler)).GetCompanyAsync("7701234567", default);
        Assert.Equal("/company/7701234567", handler.Path);
        Assert.Equal("ООО «Пекарня Восход»", company!.Name);
        Assert.Equal(CompanyStatus.Active, company.Status);
        Assert.Equal("2021-03-15", company.RegisteredAt);
        Assert.Equal(17_600_000, company.FnsRevenue12m);
        Assert.Equal(0.12, company.RevenueGrowth);
    }

    [Fact]
    public async Task Missing_company_is_null_but_a_server_error_is_unavailable()
    {
        var notFound = new MlServicesHttpClient(ClientOf(new Recorder(Read("error.json"), HttpStatusCode.NotFound)));
        Assert.Null(await notFound.GetCompanyAsync("7700000001", default));
        Assert.Null(await notFound.GetHistoryAsync("7700000001", default));

        var broken = new MlServicesHttpClient(ClientOf(new Recorder(Read("error.json"), HttpStatusCode.InternalServerError)));
        var error = await Assert.ThrowsAsync<MlUnavailableException>(() => broken.GetCompanyAsync("7701234567", default));
        Assert.Contains("company_not_found", error.Message); // код ошибки ML попадает в диагностику
        var garbage = new MlServicesHttpClient(ClientOf(new Recorder("не json")));
        await Assert.ThrowsAsync<MlUnavailableException>(() => garbage.GetCompanyAsync("7701234567", default));
    }

    [Fact]
    public async Task Credit_history_example_is_parsed()
    {
        var handler = new Recorder(Read("credit-history.response.json"));
        var history = await new MlServicesHttpClient(ClientOf(handler)).GetHistoryAsync("7701234567", default);
        Assert.Equal("/credit-history/7701234567", handler.Path);
        Assert.Equal(1, history!.ActiveLoans);
        Assert.Equal(800_000, history.TotalDebt);
        Assert.Equal(0, history.MaxOverdueDays12m);
    }

    [Fact]
    public async Task Score_request_matches_the_example_and_response_is_parsed()
    {
        var handler = new Recorder(Read("score.response.json"));
        var request = new ScoreRequest("7701234567", 67, 18_000_000, 0.12, 800_000, 0, "10.71", 4_500_000, 36,
            12_600_000, 45_000, 0, "equipment", CompanyStatus.Active);
        var result = await new ScoringHttpClient(ClientOf(handler), TimeProvider.System).ScoreAsync(request, default);

        Assert.Equal("/score", handler.Path);
        AssertSameJson(Read("score.request.json"), handler.Body);
        Assert.Equal(64, result.Score);
        Assert.Equal(RiskLevel.Medium, result.RiskLevel);
        Assert.Equal(0.07, result.ProbabilityOfDefault);
        Assert.Equal(4, result.Factors.Count);
        Assert.Equal("negative", result.Factors[2].Impact);
        Assert.Equal("scoring-v1", result.ModelVersion);
        Assert.False(result.IsStub);
    }

    [Theory]
    [InlineData("""{"score":101,"risk_level":"low","probability_of_default":0.01,"factors":[],"model_version":"x"}""")]
    [InlineData("""{"score":50,"risk_level":"unknown","probability_of_default":0.01,"factors":[],"model_version":"x"}""")]
    public async Task Score_outside_the_contract_is_rejected_not_trusted(string response)
    {
        var client = new ScoringHttpClient(ClientOf(new Recorder(response)), TimeProvider.System);
        var request = new ScoreRequest("1", 1, 1, 0, 0, 0, "", 1, 1, 0, 0, 0, "express", CompanyStatus.Active);
        await Assert.ThrowsAsync<MlUnavailableException>(() => client.ScoreAsync(request, default));
    }

    [Fact]
    public async Task Recommend_request_matches_the_example_and_response_is_parsed()
    {
        var handler = new Recorder(Read("recommend.response.json"));
        var result = await new MlServicesHttpClient(ClientOf(handler)).RecommendAsync("Хочу купить новую печь для пекарни", default);
        Assert.Equal("/recommend", handler.Path);
        AssertSameJson(Read("recommend.request.json"), handler.Body);
        Assert.Equal("equipment", result.ProductCode);
        Assert.Equal(0.86, result.Confidence);
    }

    [Fact]
    public async Task Assistant_review_request_matches_the_example_and_response_is_parsed()
    {
        var handler = new Recorder(Read("assistant-review.response.json"));
        var scoring = new ScoringSnapshot
        {
            Score = 64, RiskLevel = RiskLevel.Medium, ProbabilityOfDefault = 0.07, ModelVersion = "scoring-v1",
            Factors =
            [
                new() { Feature = "max_overdue_days_12m", Impact = "positive", Text = "Нет просрочек за последние 12 месяцев" },
                new() { Feature = "requested_amount", Impact = "negative", Text = "Запрошенная сумма — 25% годовой выручки" },
            ],
        };
        var request = new AssistantReviewRequest(
            "КЗ-2026-10507", "equipment", "Кредит на оборудование", 4_500_000, 36, "Покупка нового оборудования",
            "Ротационная печь и тестомес для второго цеха", 18_000_000, 12_600_000, 800_000, 45_000,
            new RegistryRecord
            {
                Inn = "7701234567", Name = "ООО «Пекарня Восход»", Status = CompanyStatus.Active, RegisteredAt = "2021-03-15",
                Director = "Соколова Анна Викторовна", Okved = "10.71", OkvedName = "Производство хлеба и мучных изделий недлительного хранения",
                Address = "г. Москва, ул. Примерная, д. 1, пом. 3", Ogrn = "1217700123456", FnsRevenue12m = 17_600_000, RevenueGrowth = 0.12,
            },
            new CreditHistoryRecord { Inn = "7701234567", ActiveLoans = 1, TotalDebt = 800_000, MonthlyPayments = 45_000, MaxOverdueDays12m = 0, CurrentOverdueDays = 0 },
            scoring,
            ["Стоп-факторы не найдены", "Оценка риска 64 из 100 — пограничная зона"],
            0.47, 0.25, 0.35, 0.4, 3_700_000, 48);

        var review = await new AssistantHttpClient(ClientOf(handler)).ReviewAsync(request, default);

        Assert.Equal("/assistant/review", handler.Path);
        AssertSameJson(Read("assistant-review.request.json"), handler.Body);
        Assert.Equal(DecisionKind.CounterOffer, review.Recommendation);
        Assert.Equal(3_700_000, review.Amount);
        Assert.Equal(48, review.TermMonths);
        Assert.Equal(OfferReason.Dti, review.OfferReason);
        Assert.Equal(2, review.Rationale.Count);
        Assert.Equal("llama3.1:8b-instruct-q4_K_M", review.Model);
    }

    [Theory]
    [InlineData("""{"recommendation":"maybe","comment_for_client":"x","model":"m"}""")]
    [InlineData("""{"recommendation":"request_documents","documents":["passport"],"comment_for_client":"x","model":"m"}""")]
    [InlineData("""{"recommendation":"decline","decline_reasons":["bad_mood"],"comment_for_client":"x","model":"m"}""")]
    [InlineData("""{"recommendation":"counter_offer","counter_offer":{"amount":1,"term_months":1,"reason":"whim"},"comment_for_client":"x","model":"m"}""")]
    public async Task Unknown_values_from_the_llm_are_rejected(string response)
    {
        var client = new AssistantHttpClient(ClientOf(new Recorder(response)));
        var request = JsonNode.Parse(Read("assistant-review.request.json"));
        Assert.NotNull(request);
        var review = new AssistantReviewRequest("n", "equipment", "p", 1, 1, "", "", null, null, null, null, null, null,
            new ScoringSnapshot(), [], null, null, 0.35, 0.4, null, null);
        await Assert.ThrowsAsync<MlUnavailableException>(() => client.ReviewAsync(review, default));
    }

    [Fact]
    public async Task Assistant_advice_request_matches_the_example_and_response_is_parsed()
    {
        var handler = new Recorder(Read("assistant-advice.response.json"));
        var request = new AssistantAdviceRequest(
            "КЗ-2026-10507", "ООО «Пекарня Восход»", 18_000_000, 12_600_000, 45_000,
            new ScoringSnapshot
            {
                Score = 64, RiskLevel = RiskLevel.Medium, ProbabilityOfDefault = 0.07, ModelVersion = "scoring-v1",
                Factors = [new() { Feature = "requested_amount", Impact = "negative", Text = "Запрошенная сумма — 25% годовой выручки" }],
            },
            [new AdviceLimitInput("equipment", "Кредит на оборудование", 3_700_000, 60, 96_000)]);

        var advice = await new AssistantHttpClient(ClientOf(handler)).AdviseAsync(request, default);

        Assert.Equal("/assistant/advice", handler.Path);
        AssertSameJson(Read("assistant-advice.request.json"), handler.Body);
        Assert.Contains("3 700 000", advice.Summary);
        Assert.Equal(2, advice.Recommendations.Count);
        Assert.Equal("Снизьте нагрузку", advice.Recommendations[0].Title);
    }

    [Fact]
    public void Every_example_file_is_valid_json()
    {
        foreach (var file in Directory.GetFiles(Examples, "*.json"))
            Assert.NotNull(JsonNode.Parse(File.ReadAllText(file, Encoding.UTF8)));
    }
}
