using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Contracts;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Domain;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Services;

/// <summary>Калькулятор «а что если» и рекомендации клиенту. Ничего не сохраняют: это расчёт поверх данных заявки.</summary>
public sealed class InsightsService(
    LoanCatalog catalog,
    IOptions<DecisionRules> rules,
    IScoringClient scoring,
    IAnalystAssistant assistant,
    IOptions<IntegrationsOptions> integrations,
    TimeProvider clock,
    ILogger<InsightsService> log)
{
    /// <summary>
    /// Пересчёт оценки и исхода при другой сумме и сроке. Оценку считает тот же метод скоринга (POST /score),
    /// исход — те же правила, что и при подаче заявки.
    /// </summary>
    public async Task<WhatIfResponse> WhatIfAsync(LoanApplication app, WhatIfRequest request, CancellationToken ct)
    {
        var product = catalog.Require(app.Product);
        var errors = new Dictionary<string, string>();
        if (request.Amount < product.MinAmount || request.Amount > product.MaxAmount)
            errors["amount"] = $"Для продукта «{product.Name}» — от {ApplicationValidator.Rub(product.MinAmount)} до {ApplicationValidator.Rub(product.MaxAmount)}";
        if (request.Term < product.MinTerm || request.Term > product.MaxTerm)
            errors["term"] = $"Срок — от {product.MinTerm} до {product.MaxTerm} месяцев";
        if (errors.Count > 0) throw DomainException.Validation(errors);
        if (app.Form.Revenue is null) throw DomainException.Validation("revenue", "В заявке не указана выручка.");

        var now = clock.GetUtcNow().UtcDateTime;
        var snapshot = await scoring.ScoreAsync(ApplicationFacts.BuildScoreRequest(app, now, request.Amount, request.Term), ct);
        var input = ApplicationFacts.BuildDecisionInput(app, product, snapshot, now, request.Amount, request.Term);
        var result = DecisionEngine.Decide(input, rules.Value);
        var payment = LoanMath.Annuity(request.Amount, request.Term, product.Rate);
        var load = LoanMath.DebtLoad(payment, input.Form);

        return new WhatIfResponse(
            ApplicationMapper.ToDto(snapshot),
            result.Outcome?.Kind,
            result.NeedsHuman,
            result.Outcome?.Amount,
            result.Outcome?.Term,
            Math.Round(payment),
            load,
            result.Outcome?.Comment ?? "Пограничный случай: решение примет специалист банка.",
            result.Trace.ToList());
    }

    /// <summary>
    /// Рекомендации на основе данных клиента: сколько он может получить по каждому продукту при нагрузке в пределах порога
    /// (идея «предодобренный лимит»), что мешает. Тексты пишет LLM, если она подключена; иначе — правила.
    /// </summary>
    public async Task<AdviceResponse> AdviceAsync(LoanApplication app, CancellationToken ct)
    {
        var form = app.Form;
        var limits = new List<AdviceLimitDto>();
        var net = LoanMath.MonthlyNet(form);
        if (net is > 0)
        {
            foreach (var product in catalog.All)
            {
                var r = product.Rate / 12;
                var target = net.Value * rules.Value.MaxDebtLoad - (form.Payments ?? 0);
                if (target <= 0) continue;
                var byLoad = target * (1 - Math.Pow(1 + r, -product.MaxTerm)) / r;
                var byRevenue = (form.Revenue ?? 0) * rules.Value.MaxAmountToRevenue;
                var amount = (long)(Math.Floor(Math.Min(Math.Min(byLoad, byRevenue), product.MaxAmount) / 100_000) * 100_000);
                if (amount < product.MinAmount) continue;
                limits.Add(new AdviceLimitDto(product.Id, product.Name, amount, product.MaxTerm,
                    Math.Round(LoanMath.Annuity(amount, product.MaxTerm, product.Rate))));
            }
        }

        var items = RulesAdvice(app, limits);
        var summary = limits.Count > 0
            ? $"По данным заявки при нагрузке до {Math.Round(rules.Value.MaxDebtLoad * 100)}% вам доступно до {ApplicationValidator.Rub(limits.Max(l => l.MaxAmount))}."
            : "По данным заявки подобрать сумму в пределах допустимой нагрузки не получилось.";

        if (assistant.Enabled)
        {
            try
            {
                var advice = await assistant.AdviseAsync(
                    new AssistantAdviceRequest(
                        app.Number, form.Company?.Name ?? "", form.Revenue, form.Expenses, form.Payments, app.Scoring,
                        limits.Select(l => new AdviceLimitInput(l.Product, l.ProductName, l.MaxAmount, l.Term, l.MonthlyPayment)).ToList()),
                    ct);
                return new AdviceResponse(
                    "llm:" + advice.Model, advice.Summary, limits,
                    advice.Recommendations.Select(i => new AdviceItemDto(i.Title, i.Text)).ToList());
            }
            catch (MlUnavailableException e) when (integrations.Value.Assistant.FallbackToRules)
            {
                log.LogWarning(e, "ИИ-ассистент недоступен, рекомендации по правилам");
            }
        }
        return new AdviceResponse("rules", summary, limits, items);
    }

    private List<AdviceItemDto> RulesAdvice(LoanApplication app, List<AdviceLimitDto> limits)
    {
        var items = new List<AdviceItemDto>();
        var form = app.Form;
        var product = catalog.Require(app.Product);
        var load = LoanMath.DebtLoad(LoanMath.RequestedPayment(form, product), form);
        if (load > rules.Value.MaxDebtLoad)
        {
            var (amount, term) = LoanMath.SuggestCounterOffer(form, product, rules.Value.MaxDebtLoad);
            items.Add(new AdviceItemDto(
                "Снизьте нагрузку",
                $"При запрошенных условиях платежи занимают {Math.Round(load.Value * 100)}% свободных денег. Сумма {ApplicationValidator.Rub(amount)} на {term} мес. укладывается в порог."));
        }
        if (form.Payments > 0)
            items.Add(new AdviceItemDto("Действующие кредиты", "Досрочное погашение части действующих кредитов снизит нагрузку и увеличит доступную сумму."));
        foreach (var f in app.Scoring?.Factors.Where(f => f.Impact == "negative").Take(3) ?? [])
            items.Add(new AdviceItemDto("Что снижает оценку", f.Text));
        if (items.Count == 0)
            items.Add(new AdviceItemDto("Условия в норме", "Запрошенная сумма соразмерна доходам компании."));
        return items;
    }
}
