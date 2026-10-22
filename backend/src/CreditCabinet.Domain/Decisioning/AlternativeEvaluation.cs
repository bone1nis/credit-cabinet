namespace CreditCabinet.Domain.Decisioning;

/// <summary>Расчётная проверка, не оффер. Исключённый вариант сохраняет причины для сотрудника.</summary>
public sealed record AlternativeEvaluation(AlternativeKind Kind, long Amount, int Term, IReadOnlyList<string> Violations)
{
    public bool IsAllowed => Violations.Count == 0;
}
