namespace CreditCabinet.Api.Integrations.Statements;

public sealed record StatementExtraction(
    string Source, string Model, DateOnly? PeriodFrom, DateOnly? PeriodTo,
    Dictionary<string, ExtractedStatementField> Fields, List<string> Warnings);
