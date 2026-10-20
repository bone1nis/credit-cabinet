using System.Text.Json;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Domain;

namespace CreditCabinet.Api.Services;

/// <summary>Факты о заявке для скоринга и движка решений. Общие для пайплайна, «а что если» и черновика ИИ.</summary>
public static class ApplicationFacts
{
    public static (int Months, bool Known) BusinessAge(LoanApplication app, DateTime now)
    {
        var registered = app.Enrichment?.Registry?.RegisteredAt is { Length: > 0 } r
            ? ApplicationValidator.ParseDate(r)
            : app.Form.Company is { RegisteredAt.Length: > 0 } c ? ApplicationValidator.ParseDate(c.RegisteredAt) : null;
        if (registered is null) return (120, false); // неизвестно — стоп-фактор по возрасту не применяем
        var months = (now.Year - registered.Value.Year) * 12 + now.Month - registered.Value.Month;
        if (now.Day < registered.Value.Day) months--;
        return (Math.Max(0, months), true);
    }

    public static string OkvedCode(string okved) => okved.Split(' ', 2)[0];

    public static ApplicationForm Clone(ApplicationForm form) =>
        JsonSerializer.Deserialize<ApplicationForm>(JsonSerializer.Serialize(form, JsonColumns.Options), JsonColumns.Options)!;

    public static ScoreRequest BuildScoreRequest(LoanApplication app, DateTime now, long? amount = null, int? term = null)
    {
        var f = app.Form;
        var reg = app.Enrichment?.Registry;
        var bki = app.Enrichment?.CreditHistory;
        return new ScoreRequest(
            ApplicationValidator.Digits(f.Inn),
            BusinessAge(app, now).Months,
            f.Revenue ?? 0,
            reg?.RevenueGrowth ?? 0,
            bki?.TotalDebt ?? f.Debt ?? 0,
            bki?.MaxOverdueDays12m ?? 0,
            OkvedCode(reg?.Okved ?? f.Company?.Okved ?? ""),
            amount ?? f.Amount ?? 0,
            term ?? f.Term ?? 0,
            f.Expenses ?? 0,
            bki?.MonthlyPayments ?? f.Payments ?? 0,
            bki?.CurrentOverdueDays ?? 0,
            app.Product,
            reg?.Status ?? CompanyStatus.Active);
    }

    public static DecisionInput BuildDecisionInput(
        LoanApplication app, LoanProduct product, ScoringSnapshot scoring, DateTime now, long? amount = null, int? term = null)
    {
        var form = ApplicationFacts.Clone(app.Form);
        if (amount is not null) form.Amount = amount;
        if (term is not null) form.Term = term;
        return new DecisionInput(
            product,
            form,
            app.Enrichment?.Registry?.Status ?? CompanyStatus.Active,
            BusinessAge(app, now).Months,
            app.Enrichment?.CreditHistory?.CurrentOverdueDays ?? 0,
            app.Enrichment?.CreditHistory?.MaxOverdueDays12m ?? 0,
            scoring);
    }
}
