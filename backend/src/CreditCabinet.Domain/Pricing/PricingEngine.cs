using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Domain.Pricing;

public static class PricingEngine
{
    /// <summary>Неизвестные факты не угадываются: соответствующий фактор просто не применяется, а ставка помечается неполной.</summary>
    public static RateQuote Quote(double baseRate, ApplicationForm form, int? businessAgeMonths, ScoringSnapshot? scoring, DecisionRules rules)
    {
        var policy = rules.Pricing;
        var adjustments = new List<RateAdjustment>();
        var complete = true;

        if (scoring is null) complete = false;
        else if (scoring.Score >= rules.HighScoreMin)
            adjustments.Add(new() { Code = "risk_high_zone", Delta = -policy.LowRiskDiscount, Text = "Оценка риска в высокой зоне" });
        else if (scoring.Score < rules.MediumScoreMin)
            adjustments.Add(new() { Code = "risk_borderline_zone", Delta = policy.BorderlinePremium, Text = "Оценка риска в пограничной зоне" });

        var net = LoanMath.MonthlyNet(form);
        if (net is > 0 && form.Payments is not null)
        {
            if (form.Payments.Value / net.Value >= policy.ExistingLoadFrom)
                adjustments.Add(new() { Code = "existing_load", Delta = policy.ExistingLoadPremium, Text = "Действующие платежи занимают заметную часть среднемесячного остатка" });
        }
        else complete = false;

        if (businessAgeMonths is null) complete = false;
        else if (businessAgeMonths < policy.YoungBusinessMonths)
            adjustments.Add(new() { Code = "young_business", Delta = policy.YoungBusinessPremium, Text = $"Компании меньше {policy.YoungBusinessMonths} мес." });

        var delta = Math.Clamp(adjustments.Sum(a => a.Delta), -policy.MaxDiscount, policy.MaxPremium);
        return new RateQuote
        {
            BaseRate = baseRate, Rate = Math.Round(baseRate + delta, 4), Adjustments = adjustments,
            PolicyVersion = policy.Version, Complete = complete,
        };
    }
}
