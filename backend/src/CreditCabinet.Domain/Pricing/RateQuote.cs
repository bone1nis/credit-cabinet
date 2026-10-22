namespace CreditCabinet.Domain.Pricing;

/// <summary>Ставка заявки с основанием. Не зависит от суммы и срока кандидата: один снимок для платежа, нагрузки и оффера.</summary>
public sealed class RateQuote
{
    public double BaseRate { get; init; }
    public double Rate { get; init; }
    public List<RateAdjustment> Adjustments { get; init; } = [];
    public string PolicyVersion { get; init; } = "";
    /// <summary>false — нет оценки риска или данных для части факторов: показана ставка только по известным фактам.</summary>
    public bool Complete { get; init; }
}
