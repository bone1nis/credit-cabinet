using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Decisioning;

namespace CreditCabinet.Api.Features.Applications.Processing;

/// <summary>Единая проверка решения сотрудника или его симулятора перед применением.</summary>
public static class DecisionValidation
{
    public static Dictionary<string, string> Validate(LoanApplication app, LoanProduct product,
        DecisionOutcome outcome, DecisionRules rules, DateTime now)
    {
        var errors = ApplicationValidator.ValidateDecision(app.Form, product, outcome);
        if (errors.Count > 0 || outcome.Kind is not (DecisionKind.Approve or DecisionKind.CounterOffer)) return errors;
        if (app.Scoring is not { } scoring)
        {
            errors["scoring"] = "Нет оценки риска. Допустимость условий не подтверждена.";
            return errors;
        }
        var amount = outcome.Kind == DecisionKind.Approve ? app.Form.Amount : outcome.Amount;
        var term = outcome.Kind == DecisionKind.Approve ? app.Form.Term : outcome.Term;
        if (amount is null || term is null)
        {
            errors["conditions"] = "Укажите сумму и срок кредита.";
            return errors;
        }
        var input = ApplicationFacts.BuildDecisionInput(app, product, scoring, now, rules: rules);
        var violations = DecisionEngine.ValidateCandidate(input, rules, amount.Value, term.Value, forAnalyst: true);
        if (violations.Count > 0)
            errors["conditions"] = "Условия не прошли проверку: " + string.Join("; ", violations);
        return errors;
    }
}
