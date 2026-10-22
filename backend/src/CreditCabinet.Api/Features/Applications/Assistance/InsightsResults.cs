using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Pricing;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Features.Applications.Assistance;

/// <summary>Предварительный пересчёт при другой сумме и сроке; ничего не сохраняет.</summary>
public sealed record WhatIfResult(
    ScoringSnapshot? Scoring, DecisionKind? Outlook, bool NeedsAnalyst, long? CounterAmount, int? CounterTerm,
    double MonthlyPayment, double? DebtLoad, string Explanation, IReadOnlyList<string> Trace, RateQuote Pricing);

/// <summary>Расчётные условия по продукту; это не оффер и не предодобренный лимит.</summary>
public sealed record AdviceLimit(string Product, string ProductName, long MaxAmount, int Term, double MonthlyPayment);

public sealed record AdviceItem(string Title, string Text);

public sealed record AdviceResult(string Source, string Summary, IReadOnlyList<AdviceLimit> Limits, IReadOnlyList<AdviceItem> Recommendations);
