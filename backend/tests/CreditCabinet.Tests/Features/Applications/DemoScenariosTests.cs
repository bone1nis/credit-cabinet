using CreditCabinet.Api.Data.Seeding;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Applications.Mapping;
using CreditCabinet.Api.Integrations.Stubs;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Features.Applications;

/// <summary>Демо-сценарии из README: каждый исход воспроизводится на фиксированных синтетических данных через настоящий pipeline.</summary>
public class DemoScenariosTests
{
    private static async Task<ApplicationDto> Submit(HttpClient client, TestCompany c, Func<ApplicationFormDto, ApplicationFormDto>? tweak = null)
    {
        var now = new DateTime(2026, 10, 22, 0, 0, 0, DateTimeKind.Utc);
        var company = new CompanyInfo
        {
            Source = CompanySource.Registry, Name = c.Name, Inn = c.Inn, Ogrn = c.Ogrn, Director = c.Director,
            RegisteredAt = c.RegisteredAt(now).ToString("dd.MM.yyyy"), Okved = $"{c.Okved} — {c.OkvedName}", Address = c.Address,
        };
        var form = ApplicationMapper.ToDto(DatabaseInitializer.FormOf(c, company));
        if (tweak is not null) form = tweak(form);
        var documents = (c.Product == "equipment" ? new[] { "invoice", "statement" } : ["statement"])
            .ToDictionary(k => k, k => new AttachmentDto(Guid.NewGuid(), $"{k}.pdf", 100_000, "application/pdf", now, AttachmentOrigin.Application, true));
        var id = Guid.NewGuid();
        var draft = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", new DraftRequest(c.Product, form, documents, 5, 5), 0, "d-" + id)).ReadAsync<ApplicationDto>();
        var submitted = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/submit", null, draft.Version, "s-" + id)).ReadAsync<ApplicationDto>();
        return await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
    }

    [Theory]
    [InlineData("7715432109", ApplicationStatus.Approved)]      // «Грин Логистик» — одобрение без альтернатив
    [InlineData("7701234567", ApplicationStatus.ManualReview)]  // «Пекарня Восход» — другие условия после ручной проверки
    [InlineData("6658123450", ApplicationStatus.CounterOffer)]  // «ТехСнаб» — оценка хорошая, нагрузка выше порога: другие условия сразу
    [InlineData("7802345671", ApplicationStatus.Declined)]      // «Северный ветер» — низкая оценка
    [InlineData("7725987650", ApplicationStatus.Declined)]      // «Старт Плюс» — бизнесу < 3 мес.
    [InlineData("5047123456", ApplicationStatus.Declined)]      // «Ликвид-Сервис» — компания ликвидирована
    [InlineData("500312345678", ApplicationStatus.Declined)]    // ИП Ковалёв — текущая просрочка
    public async Task Each_test_company_reaches_the_documented_outcome(string inn, ApplicationStatus expected)
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var result = await Submit(client, TestCompanies.Find(inn)!);
        Assert.Equal(expected, result.Status);
    }

    [Fact]
    public async Task Direct_approval_has_no_obstacles_and_no_artificial_alternatives()
    {
        using var app = new TestApp();
        var result = await Submit(await app.ClientAsync(), TestCompanies.Find("7715432109")!);
        Assert.Empty(result.Navigator!.Obstacles);
        Assert.Empty(result.Navigator.Candidates);
        Assert.Equal("passes_checks", result.Navigator.OriginalRequestStatus);
        Assert.Null(result.Pricing!.Adjustments.FirstOrDefault(a => a.Code == "risk_borderline_zone"));
    }

    [Fact]
    public async Task Bakery_is_the_alternatives_scenario_with_checked_candidates_and_an_individual_rate()
    {
        using var app = new TestApp();
        var result = await Submit(await app.ClientAsync(), TestCompanies.Find("7701234567")!);
        Assert.Equal("complete", result.Navigator!.CandidateState);
        Assert.NotEmpty(result.Navigator.Candidates);
        Assert.Equal(0.21, result.Pricing!.Rate); // пограничная зона: базовая 19% + 2 п. п.
    }

    [Fact]
    public async Task Revenue_far_from_the_registry_is_the_clarification_scenario()
    {
        using var app = new TestApp();
        var result = await Submit(await app.ClientAsync(), TestCompanies.Find("7701234567")!, f => f with { Revenue = 3_200_000 });
        Assert.Equal(ApplicationStatus.ManualReview, result.Status); // проверка человеком, а не отказ по оценке
        Assert.Contains(result.Navigator!.Obstacles, o => o.Code == "revenue_registry_mismatch");
    }

    [Fact]
    public async Task Confirmed_stop_factor_has_no_alternatives_and_is_a_blocked_diagnosis()
    {
        using var app = new TestApp();
        var result = await Submit(await app.ClientAsync(), TestCompanies.Find("5047123456")!);
        Assert.Equal("blocked", result.Navigator!.OriginalRequestStatus);
        Assert.Contains(result.Navigator.Obstacles, o => o.Category == "stop_factor");
        Assert.Empty(result.Navigator.Candidates);
    }
}
