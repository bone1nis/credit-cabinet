namespace CreditCabinet.Domain.Navigator;

public sealed record DiagnosticResult(string OriginalRequestStatus, IReadOnlyList<DiagnosticFinding> Obstacles);
