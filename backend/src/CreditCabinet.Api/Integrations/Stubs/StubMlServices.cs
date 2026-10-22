using CreditCabinet.Api.Integrations.Bureau;
using CreditCabinet.Api.Integrations.Recommendation;
using CreditCabinet.Api.Integrations.Registry;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Integrations.Stubs;

/// <summary>
/// Встроенные заглушки ml-services: backend работает, пока ML-команда не поднимет настоящие сервисы.
/// Это не модель и не реальные реестры: данные — только по тестовым компаниям, остальные ИНН «не найдены».
/// </summary>
public sealed class StubMlServices(TimeProvider clock) : IRegistryClient, ICreditBureauClient, IProductRecommender
{
    public Task<RegistryRecord?> GetCompanyAsync(string inn, CancellationToken ct)
    {
        var c = TestCompanies.Find(inn);
        if (c is null) return Task.FromResult<RegistryRecord?>(null);
        var registered = c.RegisteredAt(clock.GetUtcNow().UtcDateTime);
        return Task.FromResult<RegistryRecord?>(new RegistryRecord
        {
            Inn = c.Inn, Name = c.Name, Status = c.Status, RegisteredAt = registered.ToString("yyyy-MM-dd"),
            Director = c.Director, Okved = c.Okved, OkvedName = c.OkvedName, Address = c.Address, Ogrn = c.Ogrn,
            FnsRevenue12m = c.FnsRevenue, RevenueGrowth = c.Growth,
        });
    }

    public Task<CreditHistoryRecord?> GetHistoryAsync(string inn, CancellationToken ct)
    {
        var c = TestCompanies.Find(inn);
        return Task.FromResult<CreditHistoryRecord?>(c is null
            ? null
            : new CreditHistoryRecord
            {
                Inn = c.Inn, ActiveLoans = c.ActiveLoans, TotalDebt = c.Debt, MonthlyPayments = c.MonthlyPayments,
                MaxOverdueDays12m = c.MaxOverdue12m, CurrentOverdueDays = c.CurrentOverdue,
            });
    }

    public Task<ProductRecommendation> RecommendAsync(string purposeText, CancellationToken ct)
    {
        var text = purposeText.ToLowerInvariant();
        static bool Has(string text, params string[] words) => words.Any(text.Contains);
        ProductRecommendation result;
        if (Has(text, "оборудован", "печь", "станок", "техник", "линия", "автомобил"))
            result = new("equipment", 0.86, "Цель — покупка оборудования", "stub");
        else if (Has(text, "сырь", "товар", "разрыв", "поставщик", "оборот", "закупк"))
            result = new("working", 0.8, "Цель — закупка и текущая работа с поставщиками", "stub");
        else
            result = new("express", 0.4, "Цель не определена — предлагаем универсальный экспресс-кредит", "stub");
        return Task.FromResult(result);
    }
}
