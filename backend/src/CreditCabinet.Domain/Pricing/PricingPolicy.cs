namespace CreditCabinet.Domain.Pricing;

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
