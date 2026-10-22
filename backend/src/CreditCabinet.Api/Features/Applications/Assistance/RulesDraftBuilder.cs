using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Pricing;

namespace CreditCabinet.Api.Features.Applications.Assistance;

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
        var priced = ApplicationFacts.Priced(app, product, rules, now);
        var payment = LoanMath.RequestedPayment(form, priced);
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

        if (app.Scoring is not { } scoring)
        {
            var stop = ApplicationFacts.CheckStopFactors(app, rules, now);
            if (stop?.Outcome is { } stopOutcome)
            {
                draft = draft with { Recommendation = DecisionKind.Decline };
                draft.DeclineReasons.AddRange(stopOutcome.DeclineReasons ?? []);
                draft = draft with { CommentForClient = stopOutcome.Comment };
                return draft;
            }
            draft.Verify.Add("Нет оценки риска — допустимость условий не подтверждена");
            return Unconfirmed(draft);
        }
        var input = ApplicationFacts.BuildDecisionInput(app, product, scoring, now, rules: rules);
        var decision = DecisionEngine.Decide(input, rules);
        if (decision.Outcome is { Kind: DecisionKind.Decline } decline)
        {
            draft = draft with { Recommendation = DecisionKind.Decline };
            draft.DeclineReasons.AddRange(decline.DeclineReasons ?? []);
            draft = draft with { CommentForClient = decline.Comment };
            return draft;
        }
        if (scoring.Score < rules.MediumScoreMin)
            draft.Verify.Add("Пограничная оценка: условия требуют решения аналитика, автоматического одобрения нет");

        if (overLoad || overRevenue)
        {
            var (amount, term) = LoanMath.SuggestCounterOffer(form, priced, rules.MaxDebtLoad);
            var violations = DecisionEngine.ValidateCandidate(input, rules, amount, term, forAnalyst: true);
            if (amount < (form.Amount ?? 0) && amount >= product.MinAmount && violations.Count == 0)
            {
                draft = draft with { Recommendation = DecisionKind.CounterOffer };
                draft = draft with { Amount = amount };
                draft = draft with { Term = term };
                draft = draft with { OfferReason = overLoad ? OfferReason.Dti : OfferReason.Revenue };
                draft = draft with { CommentForClient = $"Чтобы ежемесячный платёж был посильным (нагрузка {Pct(load)} при ориентире банка {Pct(rules.MaxDebtLoad)}), "
                    + $"предлагаем рассмотреть {ApplicationValidator.Rub(amount)} на {term} мес. Решение принимает аналитик." };
                return draft;
            }

            draft.Verify.AddRange(violations.Select(v => $"Кандидат исключён: {v}"));
            return Unconfirmed(draft);
        }

        var originalViolations = DecisionEngine.ValidateCandidate(input, rules,
            form.Amount ?? 0, form.Term ?? 0, forAnalyst: true);
        if (originalViolations.Count > 0)
        {
            draft.Verify.AddRange(originalViolations);
            return Unconfirmed(draft);
        }
        draft = draft with { Recommendation = DecisionKind.Approve };
        draft = draft with { CommentForClient = $"Заявка соответствует критериям банка: нагрузка {Pct(load)}, сумма составляет {Pct(ratio)} годовой выручки. Предлагаем одобрить на запрошенных условиях." };
        return draft;
    }

    private static AiDraft Unconfirmed(AiDraft draft)
    {
        // Существующий запасной путь — уточнение, а не неподтверждённые условия.
        draft = draft with { Recommendation = DecisionKind.RequestDocuments };
        draft.Documents.Add(DocumentKey.Osv);
        draft = draft with { CommentForClient = "Подобрать условия по предоставленным данным не получилось. Пришлите оборотно-сальдовую ведомость по счёту 62, чтобы мы уточнили оценку." };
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
