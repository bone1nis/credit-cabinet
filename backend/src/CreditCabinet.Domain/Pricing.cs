namespace CreditCabinet.Domain;

/// <summary>
/// Демонстрационная ценовая политика (раздел "Decision:Pricing"). Это не тарифы Альфа-Банка: базовую ставку задаёт каталог продукта,
/// политика лишь ограниченно смещает её по подтверждённым фактам. Значения по умолчанию — ориентир прототипа.
/// Надбавки и скидки заданы долями (0.01 = 1 п. п.); итог не выходит за [−MaxDiscount; +MaxPremium] от базовой ставки.
/// </summary>
public sealed class PricingPolicy
{
    /// <summary>Версия политики сохраняется вместе со ставкой оффера.</summary>
    public string Version { get; set; } = "demo-1";
    /// <summary>Скидка при оценке риска в высокой зоне (от HighScoreMin).</summary>
    public double LowRiskDiscount { get; set; } = 0.01;
    /// <summary>Надбавка при оценке в пограничной зоне (ниже MediumScoreMin).</summary>
    public double BorderlinePremium { get; set; } = 0.02;
    /// <summary>Действующие платежи / среднемесячный остаток от этого значения — надбавка.</summary>
    public double ExistingLoadFrom { get; set; } = 0.20;
    public double ExistingLoadPremium { get; set; } = 0.01;
    /// <summary>Компания моложе этого возраста (мес.) — надбавка.</summary>
    public int YoungBusinessMonths { get; set; } = 24;
    public double YoungBusinessPremium { get; set; } = 0.01;
    public double MaxDiscount { get; set; } = 0.015;
    public double MaxPremium { get; set; } = 0.03;
}

public sealed class RateAdjustment
{
    public string Code { get; set; } = "";
    /// <summary>Изменение годовой ставки долей (+0.01 — на 1 п. п. выше).</summary>
    public double Delta { get; set; }
    public string Text { get; set; } = "";
}

/// <summary>Ставка заявки с основанием. Не зависит от суммы и срока кандидата: один снимок для платежа, нагрузки и оффера.</summary>
public sealed class RateQuote
{
    public double BaseRate { get; set; }
    public double Rate { get; set; }
    public List<RateAdjustment> Adjustments { get; set; } = [];
    public string PolicyVersion { get; set; } = "";
    /// <summary>false — нет оценки риска или данных для части факторов: показана ставка только по известным фактам.</summary>
    public bool Complete { get; set; }
}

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
