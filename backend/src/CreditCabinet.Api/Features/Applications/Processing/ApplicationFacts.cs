using System.Text.Json;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Pricing;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Features.Applications.Processing;

/// <summary>
/// Факты о заявке для скоринга и движка решений. Общие для пайплайна, «а что если» и черновика ИИ.
/// Параметр enrichment подставляет несохранённый снимок ЕГРЮЛ/БКИ (предварительная проверка черновика);
/// без него берётся снимок, сохранённый в заявке.
/// </summary>
public static class ApplicationFacts
{
    public static (int? Months, bool Known) BusinessAge(LoanApplication app, DateTime now, EnrichmentSnapshot? enrichment = null)
    {
        var registered = (enrichment ?? app.Enrichment)?.Registry?.RegisteredAt is { Length: > 0 } r
            ? ApplicationValidator.ParseDate(r)
            : app.Form.Company is { RegisteredAt.Length: > 0 } c ? ApplicationValidator.ParseDate(c.RegisteredAt) : null;
        if (registered is null) return (null, false);
        var months = (now.Year - registered.Value.Year) * 12 + now.Month - registered.Value.Month;
        if (now.Day < registered.Value.Day) months--;
        return (Math.Max(0, months), true);
    }

    public static string OkvedCode(string okved) => okved.Split(' ', 2)[0];

    public static DecisionResult? CheckStopFactors(LoanApplication app, DecisionRules rules, DateTime now, EnrichmentSnapshot? enrichment = null)
    {
        enrichment ??= app.Enrichment;
        var age = BusinessAge(app, now, enrichment);
        return DecisionEngine.CheckStopFactors(enrichment?.Registry?.Status,
            age.Known ? age.Months : null, enrichment?.CreditHistory?.CurrentOverdueDays, rules);
    }

    public static ApplicationForm Clone(ApplicationForm form) =>
        JsonSerializer.Deserialize<ApplicationForm>(JsonSerializer.Serialize(form, JsonColumns.Options), JsonColumns.Options)!;

    public static ScoreRequest? BuildScoreRequest(LoanApplication app, DateTime now, long? amount = null, int? term = null,
        EnrichmentSnapshot? enrichment = null)
    {
        enrichment ??= app.Enrichment;
        var f = app.Form;
        var reg = enrichment?.Registry;
        var bki = enrichment?.CreditHistory;
        var age = BusinessAge(app, now, enrichment).Months;
        var debt = bki?.TotalDebt ?? f.Debt;
        var payments = bki?.MonthlyPayments ?? f.Payments;
        var requestedAmount = amount ?? f.Amount;
        var requestedTerm = term ?? f.Term;
        var okved = reg?.Okved ?? f.Company?.Okved;
        // Внешний контракт требует числа: при неизвестном факте запрос не создаём.
        if (reg is null || bki is null || age is null || f.Revenue is not > 0
            || reg.RevenueGrowth is null || !double.IsFinite(reg.RevenueGrowth.Value)
            || debt is null || payments is null || f.Expenses is null
            || requestedAmount is null || requestedTerm is null || string.IsNullOrWhiteSpace(okved))
            return null;
        return new ScoreRequest(
            ApplicationValidator.Digits(f.Inn),
            age.Value,
            f.Revenue.Value,
            reg.RevenueGrowth.Value,
            debt.Value,
            bki.MaxOverdueDays12m,
            OkvedCode(okved),
            requestedAmount.Value,
            requestedTerm.Value,
            f.Expenses.Value,
            payments.Value,
            bki.CurrentOverdueDays,
            app.Product,
            reg.Status);
    }

    /// <summary>Ставка заявки по ценовой политике; при неполных данных помечена Complete=false.</summary>
    public static RateQuote Quote(LoanApplication app, LoanProduct product, DecisionRules rules, DateTime now, ScoringSnapshot? scoring = null,
        EnrichmentSnapshot? enrichment = null)
    {
        var age = BusinessAge(app, now, enrichment);
        return PricingEngine.Quote(product.Rate, app.Form, age.Known ? age.Months : null, app.Scoring ?? scoring, rules);
    }

    /// <summary>Продукт со ставкой по ценовой политике — для расчёта платежа и нагрузки.</summary>
    public static LoanProduct Priced(LoanApplication app, LoanProduct product, DecisionRules rules, DateTime now, ScoringSnapshot? scoring = null,
        EnrichmentSnapshot? enrichment = null) =>
        product with { Rate = Quote(app, product, rules, now, scoring, enrichment).Rate };

    /// <param name="rules">Если задан, продукт во входе получает ставку по ценовой политике — платёж и нагрузка считаются по ней.</param>
    public static DecisionInput BuildDecisionInput(
        LoanApplication app, LoanProduct product, ScoringSnapshot? scoring, DateTime now, long? amount = null, int? term = null,
        DecisionRules? rules = null, EnrichmentSnapshot? enrichment = null)
    {
        enrichment ??= app.Enrichment;
        if (rules is not null) product = Priced(app, product, rules, now, scoring, enrichment);
        var form = ApplicationFacts.Clone(app.Form);
        if (amount is not null) form = form with { Amount = amount };
        if (term is not null) form = form with { Term = term };
        var age = BusinessAge(app, now, enrichment);
        return new DecisionInput(
            product,
            form,
            enrichment?.Registry?.Status,
            age.Known ? age.Months : null,
            enrichment?.CreditHistory?.CurrentOverdueDays,
            enrichment?.CreditHistory?.MaxOverdueDays12m,
            scoring,
            enrichment?.Registry?.FnsRevenue12m);
    }
}
