namespace CreditCabinet.Domain.Navigator;

public sealed record DiagnosticFinding(string Code, string Category, string Confirmation,
    IReadOnlyList<string> Fields, string Message, string Detail);
