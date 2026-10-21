namespace CreditCabinet.Domain;

public sealed record DiagnosticFinding(string Code, string Category, string Confirmation,
    IReadOnlyList<string> Fields, string Message, string Detail);

public sealed record DiagnosticResult(string OriginalRequestStatus, IReadOnlyList<DiagnosticFinding> Obstacles);

public sealed record NavigatorSnapshot(Guid Revision, DateTime CalculatedAt, string InputFingerprint,
    string PolicyFingerprint, DiagnosticResult Diagnosis,
    string CandidateRiskState = "not_evaluated", IReadOnlyList<CheckedAlternative>? CandidateChecks = null);

/// <summary>Внутренняя проверка риска/правил, ещё без стоимости и оффера.</summary>
public sealed record CheckedAlternative(AlternativeKind Kind, long Amount, int Term,
    ScoringSnapshot Scoring, IReadOnlyList<string> Violations)
{
    public bool PassesRules => Violations.Count == 0;
}

public sealed class NavigatorData
{
    public int SchemaVersion { get; set; } = 1;
    public NavigatorSnapshot? Current { get; set; }
    public List<NavigatorSnapshot> Previous { get; set; } = [];
}
