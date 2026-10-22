using CreditCabinet.Api.Features.Applications.Assistance;
using CreditCabinet.Api.Features.Applications.Dtos;

namespace CreditCabinet.Api.Features.Applications.Mapping;

public static class InsightsMapper
{
    public static WhatIfResponse ToDto(WhatIfResult r) => new(
        r.Scoring is { } s ? ApplicationMapper.ToDto(s) : null, r.Outlook, r.NeedsAnalyst, r.CounterAmount, r.CounterTerm,
        r.MonthlyPayment, r.DebtLoad, r.Explanation, r.Trace.ToList(), ApplicationMapper.ToDto(r.Pricing));

    public static AdviceResponse ToDto(AdviceResult r) => new(
        r.Source, r.Summary,
        r.Limits.Select(l => new AdviceLimitDto(l.Product, l.ProductName, l.MaxAmount, l.Term, l.MonthlyPayment)).ToList(),
        r.Recommendations.Select(i => new AdviceItemDto(i.Title, i.Text)).ToList());
}
