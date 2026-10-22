using CreditCabinet.Domain.Pricing;

namespace CreditCabinet.Domain.Decisioning;

/// <summary>
/// Пороги и правила решения. Задаются конфигурацией (раздел "Decision"), а не кодом:
/// границы зон оценки выбираются после того, как ML покажет распределение скоров на синтетике.
/// Значения по умолчанию — ориентир прототипа, не условия банка.
/// </summary>
public sealed class DecisionRules
{
    /// <summary>Оценка от этого значения — высокая зона.</summary>
    public int HighScoreMin { get; set; } = 75;
    /// <summary>[MediumScoreMin, HighScoreMin) — средняя зона.</summary>
    public int MediumScoreMin { get; set; } = 65;
    /// <summary>[LowScoreBelow, MediumScoreMin) — пограничная зона: ручная проверка. Ниже — низкая зона: отказ.</summary>
    public int LowScoreBelow { get; set; } = 50;

    /// <summary>Допустимая долговая нагрузка с учётом нового платежа.</summary>
    public double MaxDebtLoad { get; set; } = 0.35;
    /// <summary>Допустимое отношение суммы кредита к годовой выручке.</summary>
    public double MaxAmountToRevenue { get; set; } = 0.4;

    /// <summary>Заявленная выручка к выручке по ФНС: вне [Min; Max] сведения считаются противоречивыми и идут на проверку человеку.</summary>
    public double RevenueMismatchMin { get; set; } = 0.25;
    public double RevenueMismatchMax { get; set; } = 4.0;

    // Стоп-факторы (продуктовая сводка, правила решения).
    public int StopOverdueDays { get; set; } = 90;
    public int StopBusinessAgeMonths { get; set; } = 3;

    /// <summary>Срок ответа клиента на предложение, дней.</summary>
    public int OfferValidDays { get; set; } = 7;

    /// <summary>Демонстрационная ценовая политика: смещение ставки каталога по подтверждённым фактам.</summary>
    public PricingPolicy Pricing { get; set; } = new();
}
