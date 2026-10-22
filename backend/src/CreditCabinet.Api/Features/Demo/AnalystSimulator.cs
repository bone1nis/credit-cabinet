using CreditCabinet.Api.Features.Applications.Assistance;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Decisioning;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Demo;

/// <summary>
/// Симулятор сотрудника банка (ответ организаторов: «всю работу сотрудника мы сделаем симуляцией»).
/// Берёт заявку из ручной проверки и принимает черновик ИИ — так сквозной сценарий проходится без живого аналитика.
/// Живой аналитик может принять решение раньше: симулятор трогает только заявки в «Ручной проверке».
/// </summary>
public sealed class AnalystSimulator(
    LoanCatalog catalog, IOptions<DecisionRules> rules, TimeProvider clock, ILogger<AnalystSimulator> log)
{
    public const string Actor = "Симулятор аналитика";

    /// <returns>true — решение применено; false — черновика нет или он не прошёл проверку (решение за человеком).</returns>
    public bool TryDecide(LoanApplication app)
    {
        if (app.Status != ApplicationStatus.ManualReview || app.AiDraft is not { } draft) return false;
        var outcome = AiDraftMapper.ToOutcome(draft);
        var now = clock.GetUtcNow().UtcDateTime;
        var errors = DecisionValidation.Validate(app, catalog.Require(app.Product), outcome, rules.Value, now);
        if (errors.Count > 0)
        {
            log.LogWarning("Симулятор пропустил заявку {Number}: черновик не прошёл проверку ({Problems})",
                app.Number, string.Join("; ", errors.Values));
            return false;
        }
        var source = draft.Source == "llm" ? "черновик ИИ" : "черновик по правилам";
        app.ApplyOutcome(outcome, $"{Actor} ({source})", rules.Value, now, ApplicationFacts.Quote(app, catalog.Require(app.Product), rules.Value, now));
        return true;
    }
}
