using System.Text.Json;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Domain;

namespace CreditCabinet.Api.Services;

/// <summary>Факты о заявке для скоринга и движка решений. Общие для пайплайна, «а что если» и черновика ИИ.</summary>
public static class ApplicationFacts
{
    public static (int? Months, bool Known) BusinessAge(LoanApplication app, DateTime now)
    {
        var registered = app.Enrichment?.Registry?.RegisteredAt is { Length: > 0 } r
            ? ApplicationValidator.ParseDate(r)
            : app.Form.Company is { RegisteredAt.Length: > 0 } c ? ApplicationValidator.ParseDate(c.RegisteredAt) : null;
        if (registered is null) return (null, false);
        var months = (now.Year - registered.Value.Year) * 12 + now.Month - registered.Value.Month;
        if (now.Day < registered.Value.Day) months--;
        return (Math.Max(0, months), true);
    }

    public static string OkvedCode(string okved) => okved.Split(' ', 2)[0];

    public static DecisionResult? CheckStopFactors(LoanApplication app, DecisionRules rules, DateTime now)
    {
        var age = BusinessAge(app, now);
        return DecisionEngine.CheckStopFactors(app.Enrichment?.Registry?.Status,
            age.Known ? age.Months : null, app.Enrichment?.CreditHistory?.CurrentOverdueDays, rules);
    }

    public static ApplicationForm Clone(ApplicationForm form) =>
        JsonSerializer.Deserialize<ApplicationForm>(JsonSerializer.Serialize(form, JsonColumns.Options), JsonColumns.Options)!;

    public static ScoreRequest? BuildScoreRequest(LoanApplication app, DateTime now, long? amount = null, int? term = null)
    {
        var f = app.Form;
        var reg = app.Enrichment?.Registry;
        var bki = app.Enrichment?.CreditHistory;
        var age = BusinessAge(app, now).Months;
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

    public static DecisionInput BuildDecisionInput(
        LoanApplication app, LoanProduct product, ScoringSnapshot? scoring, DateTime now, long? amount = null, int? term = null)
    {
        var form = ApplicationFacts.Clone(app.Form);
        if (amount is not null) form.Amount = amount;
        if (term is not null) form.Term = term;
        var age = BusinessAge(app, now);
        return new DecisionInput(
            product,
            form,
            app.Enrichment?.Registry?.Status,
            age.Known ? age.Months : null,
            app.Enrichment?.CreditHistory?.CurrentOverdueDays,
            app.Enrichment?.CreditHistory?.MaxOverdueDays12m,
            scoring);
    }
}
