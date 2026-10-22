namespace CreditCabinet.Api.Integrations.Statements;

/// <summary>Предложенные значения, а не изменения анкеты. null означает «не удалось определить».</summary>
public sealed record ExtractedStatementField(long? Value, string? Evidence, int? Page, double? Confidence);
