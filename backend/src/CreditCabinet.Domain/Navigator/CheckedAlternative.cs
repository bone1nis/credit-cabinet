using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Domain.Navigator;

/// <summary>Внутренняя проверка риска/правил, ещё без стоимости и оффера.</summary>
public sealed record CheckedAlternative(AlternativeKind Kind, long Amount, int Term,
    ScoringSnapshot Scoring, IReadOnlyList<string> Violations)
{
    public bool PassesRules => Violations.Count == 0;
}
