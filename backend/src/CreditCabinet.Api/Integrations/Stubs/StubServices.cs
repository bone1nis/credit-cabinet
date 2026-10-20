using CreditCabinet.Domain;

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

/// <summary>
/// Заглушка скоринга: простая формула, а НЕ обученная модель. Подобрана так, чтобы тестовые компании
/// давали разные исходы (Пекарня: 4,5 млн → 64, 2 млн → 78). Результат помечается IsStub и «stub-rules-v0».
/// </summary>
public sealed class StubScoringClient(TimeProvider clock) : IScoringClient
{
    public const string ModelVersion = "stub-rules-v0";

    public Task<ScoringSnapshot> ScoreAsync(ScoreRequest r, CancellationToken ct)
    {
        var revenue = Math.Max(1, r.AnnualRevenue);
        var ratio = (double)r.RequestedAmount / revenue;
        var score = 60.0;
        var factors = new List<ScoreFactor>();

        if (r.MaxOverdueDays12m == 0)
        {
            score += 10;
            factors.Add(new() { Feature = "max_overdue_days_12m", Impact = "positive", Text = "Нет просрочек за последние 12 месяцев" });
        }
        else
        {
            score -= Math.Min(40, r.MaxOverdueDays12m / 2.0);
            factors.Add(new() { Feature = "max_overdue_days_12m", Impact = "negative", Text = $"Были просрочки за последние 12 месяцев (до {r.MaxOverdueDays12m} дн.)" });
        }

        if (r.CurrentOverdueDays > 0)
        {
            score -= Math.Min(30, r.CurrentOverdueDays / 3.0);
            factors.Add(new() { Feature = "current_overdue_days", Impact = "negative", Text = $"Текущая просрочка {r.CurrentOverdueDays} дн." });
        }

        if (r.BusinessAgeMonths >= 36)
        {
            score += 8;
            factors.Add(new() { Feature = "business_age_months", Impact = "positive", Text = "Компания работает больше 3 лет" });
        }
        else if (r.BusinessAgeMonths >= 12) score += 4;
        else if (r.BusinessAgeMonths < 6)
        {
            score -= 8;
            factors.Add(new() { Feature = "business_age_months", Impact = "negative", Text = "Компания работает меньше полугода" });
        }

        var growth = Math.Clamp(r.RevenueGrowth * 33, -10, 10);
        score += growth;
        if (r.RevenueGrowth > 0.05) factors.Add(new() { Feature = "revenue_growth", Impact = "positive", Text = "Выручка растёт" });
        else if (r.RevenueGrowth < -0.05) factors.Add(new() { Feature = "revenue_growth", Impact = "negative", Text = "Выручка снижается" });

        score -= 288 * ratio * ratio;
        if (ratio > 0.15)
            factors.Add(new() { Feature = "requested_amount", Impact = "negative", Text = $"Запрошенная сумма — {Math.Round(ratio * 100)}% годовой выручки" });

        score -= 10.0 * r.TotalDebt / revenue;
        if (r.MonthlyDebtPayments > 0)
            factors.Add(new() { Feature = "monthly_debt_payments", Impact = "negative", Text = $"Действующие кредиты: платежи {ApplicationValidator.Rub(r.MonthlyDebtPayments)} в месяц" });

        var rounded = (int)Math.Clamp(Math.Round(score, MidpointRounding.AwayFromZero), 0, 100);
        return Task.FromResult(new ScoringSnapshot
        {
            Score = rounded,
            RiskLevel = rounded >= 75 ? RiskLevel.Low : rounded >= 50 ? RiskLevel.Medium : RiskLevel.High,
            ProbabilityOfDefault = Math.Round(Math.Clamp(0.04 + (78 - rounded) * 0.00214, 0.005, 0.6), 3),
            Factors = factors,
            ModelVersion = ModelVersion,
            IsStub = true,
            At = clock.GetUtcNow().UtcDateTime,
        });
    }
}
