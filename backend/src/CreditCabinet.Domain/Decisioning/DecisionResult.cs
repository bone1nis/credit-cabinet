namespace CreditCabinet.Domain.Decisioning;

/// <param name="Outcome">null — решение за человеком (ручная проверка).</param>
/// <param name="Trace">Какие правила сработали и почему — для аналитика и аудита.</param>
public sealed record DecisionResult(DecisionOutcome? Outcome, IReadOnlyList<string> Trace)
{
    public bool NeedsHuman => Outcome is null;
}
