namespace CreditCabinet.Domain.Pricing;

public sealed class RateAdjustment
{
    public string Code { get; init; } = "";
    /// <summary>Изменение годовой ставки долей (+0.01 — на 1 п. п. выше).</summary>
    public double Delta { get; init; }
    public string Text { get; init; } = "";
}
