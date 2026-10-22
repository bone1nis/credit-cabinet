namespace CreditCabinet.Domain.Navigator;

public sealed record NavigatorSnapshot(Guid Revision, DateTime CalculatedAt, string InputFingerprint,
    string PolicyFingerprint, DiagnosticResult Diagnosis,
    string CandidateRiskState = "not_evaluated", IReadOnlyList<CheckedAlternative>? CandidateChecks = null);
