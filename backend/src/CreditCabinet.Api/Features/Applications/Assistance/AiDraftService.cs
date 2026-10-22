using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Integrations.Assistant;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Pricing;
using CreditCabinet.Domain.Risk;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Applications.Assistance;

/// <summary>
/// Черновик решения для аналитика. Первым работает ИИ (LLM с открытыми весами), затем подключается сотрудник
/// и правит его вручную. Ответ модели — недоверенный ввод: проверяется теми же правилами, что и решение человека.
/// </summary>
public sealed class AiDraftService(
    IAnalystAssistant assistant,
    LoanCatalog catalog,
    IOptions<DecisionRules> rules,
    IOptions<IntegrationsOptions> integrations,
    TimeProvider clock,
    ILogger<AiDraftService> log)
{
    public async Task<AiDraft> BuildAsync(LoanApplication app, CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var product = catalog.Require(app.Product);
        var fallback = integrations.Value.Assistant.FallbackToRules;
        var rulesDraft = RulesDraftBuilder.Build(app, product, rules.Value, now);

        if (app.Scoring is not { } scoring)
        {
            // Служебные заявки очереди (демо-данные) не проходили скоринг: черновик строят только правила.
            rulesDraft.Verify.Insert(0, "Оценка риска не рассчитывалась — черновик построен по правилам без неё");
            return rulesDraft;
        }

        if (!assistant.Enabled)
        {
            if (!fallback) throw new MlUnavailableException("LLM-ассистент не подключён.");
            return rulesDraft;
        }

        try
        {
            var review = await assistant.ReviewAsync(BuildRequest(app, product, scoring, now), ct);
            var draft = new AiDraft
            {
                Source = "llm", Model = review.Model, CreatedAt = now, Recommendation = review.Recommendation,
                Amount = review.Amount, Term = review.TermMonths, OfferReason = review.OfferReason,
                Documents = review.Documents.ToList(), DeclineReasons = review.DeclineReasons.ToList(),
                CommentForClient = review.CommentForClient, Rationale = review.Rationale.ToList(),
                Risks = review.Risks.ToList(), Verify = review.Verify.ToList(),
            };
            var problems = ApplicationValidator.ValidateDecision(app.Form, product, AiDraftMapper.ToOutcome(draft));
            if (problems.Count == 0)
            {
                // Подсказки по сверке данных строим сами: они не зависят от модели.
                RulesDraftBuilder.AddVerificationHints(app, draft);
                return draft;
            }

            log.LogWarning("Черновик ИИ по заявке {Number} не прошёл проверку: {Problems}", app.Number, string.Join("; ", problems.Values));
            if (!fallback) throw new MlUnavailableException($"ИИ вернул решение, не прошедшее проверку: {problems.Values.First()}");
            rulesDraft.Verify.Insert(0, $"Ответ ИИ не прошёл проверку ({problems.Values.First()}) — показан черновик по правилам");
            return rulesDraft;
        }
        catch (MlUnavailableException e) when (fallback)
        {
            log.LogWarning(e, "ИИ-ассистент недоступен для заявки {Number}, черновик построен по правилам", app.Number);
            rulesDraft.Verify.Insert(0, "ИИ-ассистент недоступен — черновик построен по правилам, не нейросетью");
            return rulesDraft;
        }
    }

    private AssistantReviewRequest BuildRequest(LoanApplication app, LoanProduct product, ScoringSnapshot scoring, DateTime now)
    {
        var form = app.Form;
        product = ApplicationFacts.Priced(app, product, rules.Value, now);
        var payment = LoanMath.RequestedPayment(form, product);
        var (amount, term) = LoanMath.SuggestCounterOffer(form, product, rules.Value.MaxDebtLoad);
        return new AssistantReviewRequest(
            app.Number, product.Id, product.Name, form.Amount ?? 0, form.Term ?? 0, form.Purpose, form.What,
            form.Revenue, form.Expenses, form.Debt, form.Payments,
            app.Enrichment?.Registry, app.Enrichment?.CreditHistory, scoring, app.DecisionTrace,
            LoanMath.DebtLoad(payment, form), LoanMath.AmountToRevenue(form),
            rules.Value.MaxDebtLoad, rules.Value.MaxAmountToRevenue,
            amount < (form.Amount ?? 0) ? amount : null, amount < (form.Amount ?? 0) ? term : null);
    }
}
