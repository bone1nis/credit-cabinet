using CreditCabinet.Domain.Pricing;

namespace CreditCabinet.Domain.Applications;

public sealed record Offer
{
    public long Amount { get; init; }
    public int Term { get; init; }
    /// <summary>null — одобрение на запрошенных условиях.</summary>
    public OfferReason? Reason { get; init; }
    public string Comment { get; init; } = "";
    public DateTime ValidUntil { get; init; }
    /// <summary>Итоговая годовая ставка оффера; null у предложений, созданных до ценовой политики (тогда действует ставка каталога).</summary>
    public double? Rate { get; init; }
    public List<RateAdjustment>? RateBasis { get; init; }
    public string? PricingVersion { get; init; }

    /// <summary>Копия оффера с зафиксированными ставкой и основанием.</summary>
    public Offer WithRate(RateQuote? quote)
    {
        if (quote is null) return this;
        return this with
        {
            Rate = quote.Rate,
            RateBasis = quote.Adjustments.Select(a => new RateAdjustment { Code = a.Code, Delta = a.Delta, Text = a.Text }).ToList(),
            PricingVersion = quote.PolicyVersion,
        };
    }
}
