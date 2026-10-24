namespace CreditCabinet.Api.Features.Files.Dtos;

public sealed record DownloadUrlResponse(string Url);

/// <summary>Предложенные значения из выписки; null — «не удалось определить». Анкету не меняет.</summary>
public sealed record StatementFieldDto(long? Value, string? Evidence, int? Page, double? Confidence);

/// <summary>Счёт клиента из выписки 1С: период и итоги банка. Номер маскируется до последних 4 цифр.</summary>
public sealed record StatementAccountDto(string Number, DateOnly? From, DateOnly? To,
    decimal? OpeningBalance, decimal? TotalIn, decimal? TotalOut, decimal? ClosingBalance);

/// <summary>accounts и operationsCount — только у встроенного разбора 1С (аддитивно; у внешнего обработчика null).</summary>
public sealed record StatementExtractionDto(
    string Source, string Model, DateOnly? PeriodFrom, DateOnly? PeriodTo,
    Dictionary<string, StatementFieldDto> Fields, List<string> Warnings,
    List<StatementAccountDto>? Accounts = null, int? OperationsCount = null);

/// <summary>Текст выписки в формате 1CClientBankExchange, вставленный клиентом вместо загрузки файла.</summary>
public sealed record StatementTextRequest(string Text);
