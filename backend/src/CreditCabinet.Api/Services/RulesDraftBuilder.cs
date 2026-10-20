using CreditCabinet.Domain;

namespace CreditCabinet.Api.Services;

/// <summary>
/// Черновик решения по правилам — запасной вариант, когда LLM-ассистент не подключён или недоступен.
/// Он явно помечается source = "rules" и не выдаётся за нейросеть.
/// </summary>
public static class RulesDraftBuilder
{
    public const string Model = "rules-v1";

    public static AiDraft Build(LoanApplication app, LoanProduct product, DecisionRules rules, DateTime now)
    {
        var form = app.Form;
        var payment = LoanMath.RequestedPayment(form, product);
        var load = LoanMath.DebtLoad(payment, form);
        var ratio = LoanMath.AmountToRevenue(form);
        var overLoad = load is null || load > rules.MaxDebtLoad;
        var overRevenue = ratio is null || ratio > rules.MaxAmountToRevenue;

        var draft = new AiDraft { Source = "rules", Model = Model, CreatedAt = now };
        draft.Rationale.AddRange(app.DecisionTrace);
        if (load is not null)
            draft.Rationale.Add($"Платёж по запрошенным условиям ≈ {ApplicationValidator.Rub((long)Math.Round(payment))}, нагрузка {Pct(load)} при пороге {Pct(rules.MaxDebtLoad)}");
        foreach (var f in app.Scoring?.Factors.Where(f => f.Impact == "positive") ?? [])
            draft.Rationale.Add($"Плюс: {f.Text}");
        foreach (var f in app.Scoring?.Factors.Where(f => f.Impact == "negative") ?? [])
            draft.Risks.Add(f.Text);

        AddVerificationHints(app, draft);

        if (overLoad || overRevenue)
        {
            var (amount, term) = LoanMath.SuggestCounterOffer(form, product, rules.MaxDebtLoad);
            if (amount < (form.Amount ?? 0) && amount >= product.MinAmount)
            {
                draft.Recommendation = DecisionKind.CounterOffer;
                draft.Amount = amount;
                draft.Term = term;
                draft.OfferReason = overLoad ? OfferReason.Dti : OfferReason.Revenue;
                draft.CommentForClient =
                    $"Чтобы ежемесячный платёж был посильным (нагрузка {Pct(load)} при ориентире банка {Pct(rules.MaxDebtLoad)}), "
                    + $"предлагаем {ApplicationValidator.Rub(amount)} на {term} мес. Оставшуюся часть можно оплатить из собственных средств.";
                return draft;
            }

            draft.Recommendation = DecisionKind.RequestDocuments;
            draft.Documents.Add(DocumentKey.Osv);
            draft.CommentForClient =
                "Подобрать условия по предоставленным данным не получилось. Пришлите оборотно-сальдовую ведомость по счёту 62, чтобы мы уточнили оценку.";
            return draft;
        }

        draft.Recommendation = DecisionKind.Approve;
        draft.CommentForClient =
            $"Заявка соответствует критериям банка: нагрузка {Pct(load)}, сумма составляет {Pct(ratio)} годовой выручки. Предлагаем одобрить на запрошенных условиях.";
        return draft;
    }

    /// <summary>Подсказки аналитику: на что обратить внимание перед решением.</summary>
    public static void AddVerificationHints(LoanApplication app, AiDraft draft)
    {
        var form = app.Form;
        var registry = app.Enrichment?.Registry;
        var history = app.Enrichment?.CreditHistory;

        if (app.Enrichment is not null && registry is null)
            draft.Verify.Add("Компании нет в реестре — данные о ней введены клиентом вручную");
        if (registry?.FnsRevenue12m is > 0 and var fns && form.Revenue is { } declared)
        {
            var ratio = (double)declared / fns;
            if (ratio is > 1.3 or < 0.7)
                draft.Verify.Add($"Выручка в анкете ({ApplicationValidator.Rub(declared)}) в {ratio:0.0} раза отличается от данных ФНС ({ApplicationValidator.Rub(fns)}) — проверьте");
        }
        if (history is not null && form.Debt is { } debt && Math.Abs(history.TotalDebt - debt) > 0.2 * Math.Max(1, history.TotalDebt))
            draft.Verify.Add($"Долг в анкете ({ApplicationValidator.Rub(debt)}) расходится с кредитной историей ({ApplicationValidator.Rub(history.TotalDebt)})");
        if (history is not null && form.Payments is { } payments && history.MonthlyPayments > 0
            && Math.Abs(history.MonthlyPayments - payments) > 0.2 * history.MonthlyPayments)
            draft.Verify.Add($"Платежи по кредитам в анкете ({ApplicationValidator.Rub(payments)}) расходятся с кредитной историей ({ApplicationValidator.Rub(history.MonthlyPayments)})");
        if (form.FromStatement.Count > 0)
            draft.Verify.Add("Часть финансовых показателей подставлена из выписки — сверьте с документом");
    }

    private static string Pct(double? value) => value is null ? "—" : $"{Math.Round(value.Value * 100)}%";
}
