namespace CreditCabinet.Api.Integrations.Statements;

/// <summary>Предложенные показатели. Accounts и OperationsCount заполняет встроенный разбор формата 1С; у внешнего обработчика их нет.</summary>
public sealed record StatementExtraction(
    string Source, string Model, DateOnly? PeriodFrom, DateOnly? PeriodTo,
    Dictionary<string, ExtractedStatementField> Fields, List<string> Warnings,
    IReadOnlyList<StatementAccount>? Accounts = null, int? OperationsCount = null);
