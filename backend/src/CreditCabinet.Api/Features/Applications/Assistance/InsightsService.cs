using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Applications.Commands;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Integrations.Assistant;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Pricing;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Applications.Assistance;

/// <summary>Калькулятор «а что если» и рекомендации клиенту. Ничего не сохраняют: это расчёт поверх данных заявки.</summary>
public sealed class InsightsService(
    LoanCatalog catalog,
    IOptions<DecisionRules> rules,
    IScoringClient scoring,
    EnrichmentSource enrichmentSource,
    IAnalystAssistant assistant,
    IOptions<IntegrationsOptions> integrations,
    TimeProvider clock,
    ILogger<InsightsService> log)
{
    /// <summary>
    /// Пересчёт оценки и исхода при другой сумме и сроке. Оценку считает тот же метод скоринга (POST /score),
    /// исход — те же правила, что и при подаче заявки.
    /// Черновик с согласием клиента на запрос в БКИ проверяется полностью: сведения ЕГРЮЛ/БКИ запрашиваются
    /// теми же клиентами, что в пайплайне, но не сохраняются. Только для сохранённых суммы и срока —
    /// движение слайдеров не порождает запросов во внешние сервисы.
    /// </summary>
    public async Task<WhatIfResult> WhatIfAsync(LoanApplication app, WhatIfQuery request, CancellationToken ct)
    {
        var product = catalog.Require(app.Product);
        var errors = new Dictionary<string, string>();
        if (request.Amount < product.MinAmount || request.Amount > product.MaxAmount)
            errors["amount"] = $"Для продукта «{product.Name}» — от {ApplicationValidator.Rub(product.MinAmount)} до {ApplicationValidator.Rub(product.MaxAmount)}";
        if (request.Term < product.MinTerm || request.Term > product.MaxTerm)
            errors["term"] = $"Срок — от {product.MinTerm} до {product.MaxTerm} месяцев";
        if (errors.Count > 0) throw DomainException.Validation(errors);
        var now = clock.GetUtcNow().UtcDateTime;
        var form = app.Form;
        var enrichment = app.Status == ApplicationStatus.Draft && app.Enrichment is null && form.Consent
                         && request.Amount == form.Amount && request.Term == form.Term
            ? await enrichmentSource.FetchAsync(app, now, ct)
            : null;
        var quote = ApplicationFacts.Quote(app, product, rules.Value, now, enrichment: enrichment);
        var payment = LoanMath.Annuity(request.Amount, request.Term, quote.Rate);
        var scoreRequest = ApplicationFacts.BuildScoreRequest(app, now, request.Amount, request.Term, enrichment);
        if (form.Revenue is null or <= 0 || form.Expenses is null || form.Debt is null || form.Payments is null
            || scoreRequest is null)
        {
            var stop = ApplicationFacts.CheckStopFactors(app, rules.Value, now, enrichment);
            return new WhatIfResult(
                null, stop?.Outcome?.Kind, stop is null, null, null,
                Math.Round(payment), LoanMath.DebtLoad(payment, form),
                stop?.Outcome?.Comment ?? "Предварительный расчёт платежа. Недостаточно данных для проверки условий кредита.",
                stop?.Trace.ToList() ?? [], quote);
        }

        var snapshot = await scoring.ScoreAsync(scoreRequest, ct);
        quote = ApplicationFacts.Quote(app, product, rules.Value, now, snapshot, enrichment);
        payment = LoanMath.Annuity(request.Amount, request.Term, quote.Rate);
        var input = ApplicationFacts.BuildDecisionInput(app, product, snapshot, now, request.Amount, request.Term, rules.Value, enrichment);
        var result = DecisionEngine.Decide(input, rules.Value);
        var load = LoanMath.DebtLoad(payment, input.Form);

        return new WhatIfResult(
            snapshot,
            result.Outcome?.Kind,
            result.NeedsHuman,
            result.Outcome?.Amount,
            result.Outcome?.Term,
            Math.Round(payment),
            load,
            result.Outcome?.Comment ?? "Автоматическое решение не подтверждено. Требуется проверка специалистом банка.",
            result.Trace.ToList(),
            quote);
    }

    /// <summary>
    /// Расчётные условия по продуктам с проверкой текущих сведений; не оффер и не предодобренный лимит.
    /// Тексты пишет LLM, если она подключена; иначе — правила.
    /// </summary>
    public async Task<AdviceResult> AdviceAsync(LoanApplication app, CancellationToken ct)
    {
        var form = app.Form;
        var limits = new List<AdviceLimit>();
        var net = LoanMath.MonthlyNet(form);
        var now = clock.GetUtcNow().UtcDateTime;
        if (net is > 0 && form.Payments is not null && form.Debt is not null && app.Scoring is { } snapshot)
        {
            foreach (var product in catalog.All)
            {
                var target = net.Value * rules.Value.MaxDebtLoad - form.Payments.Value;
                if (target <= 0) continue;
                var rate = ApplicationFacts.Quote(app, product, rules.Value, now).Rate;
                var byLoad = LoanMath.PrincipalForPayment(target, product.MaxTerm, rate);
                var byRevenue = form.Revenue!.Value * rules.Value.MaxAmountToRevenue;
                var amount = (long)(Math.Floor(Math.Min(Math.Min(byLoad, byRevenue), product.MaxAmount) / 100_000) * 100_000);
                if (amount < product.MinAmount) continue;
                var input = ApplicationFacts.BuildDecisionInput(app, product, snapshot, now, amount, product.MaxTerm, rules.Value);
                if (DecisionEngine.ValidateCandidate(input, rules.Value, amount, product.MaxTerm, forAnalyst: true).Count > 0)
                    continue;
                limits.Add(new AdviceLimit(product.Id, product.Name, amount, product.MaxTerm,
                    Math.Round(LoanMath.Annuity(amount, product.MaxTerm, rate))));
            }
        }

        var items = RulesAdvice(app, limits);
        var summary = limits.Count > 0
            ? $"Расчётные условия по текущим данным: до {ApplicationValidator.Rub(limits.Max(l => l.MaxAmount))}. Это не оффер: условия требуют рассмотрения сотрудником и актуальной проверки."
            : "По текущим данным не найдено проверенных расчётных условий. Это не обещание одобрения после изменения суммы или срока.";

        if (assistant.Enabled)
        {
            try
            {
                var advice = await assistant.AdviseAsync(
                    new AssistantAdviceRequest(
                        app.Number, form.Company?.Name ?? "", form.Revenue, form.Expenses, form.Payments, app.Scoring,
                        limits.Select(l => new AdviceLimitInput(l.Product, l.ProductName, l.MaxAmount, l.Term, l.MonthlyPayment)).ToList()),
                    ct);
                return new AdviceResult(
                    "llm:" + advice.Model, advice.Summary, limits,
                    advice.Recommendations.Select(i => new AdviceItem(i.Title, i.Text)).ToList());
            }
            catch (MlUnavailableException e) when (integrations.Value.Assistant.FallbackToRules)
            {
                log.LogWarning(e, "ИИ-ассистент недоступен, рекомендации по правилам");
            }
        }
        return new AdviceResult("rules", summary, limits, items);
    }

    private List<AdviceItem> RulesAdvice(LoanApplication app, List<AdviceLimit> limits)
    {
        var items = new List<AdviceItem>();
        var form = app.Form;
        var product = catalog.Require(app.Product);
        var load = LoanMath.DebtLoad(LoanMath.RequestedPayment(form, ApplicationFacts.Priced(app, product, rules.Value, clock.GetUtcNow().UtcDateTime)), form);
        if (load > rules.Value.MaxDebtLoad)
        {
            var candidate = limits.FirstOrDefault(l => l.Product == product.Id);
            items.Add(new AdviceItem(
                "Снизьте нагрузку",
                $"При запрошенных условиях платежи занимают {Math.Round(load.Value * 100)}% свободных денег. "
                + (candidate is not null
                    ? $"Для рассмотрения сотрудником рассчитано до {ApplicationValidator.Rub(candidate.MaxAmount)} на {candidate.Term} мес.; это не действующее предложение."
                    : "Проверенных расчётных условий не найдено; изменение срока само по себе не снимает остальные ограничения.")));
        }
        if (form.Payments > 0)
            items.Add(new AdviceItem("Действующие кредиты", "Снижение действующих платежей может уменьшить нагрузку. Допустимость новых условий нужно проверить отдельно."));
        foreach (var f in app.Scoring?.Factors.Where(f => f.Impact == "negative").Take(3) ?? [])
            items.Add(new AdviceItem("Что снижает оценку", f.Text));
        if (items.Count == 0)
            items.Add(new AdviceItem("Проверка условий", "Расчёт не заменяет решение банка. Проверьте полноту исходных данных и остальные ограничения."));
        return items;
    }
}
