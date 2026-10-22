namespace CreditCabinet.Api.Features.Files.Dtos;

public sealed record DownloadUrlResponse(string Url);

/// <summary>Предложенные значения из выписки; null — «не удалось определить». Анкету не меняет.</summary>
public sealed record StatementFieldDto(long? Value, string? Evidence, int? Page, double? Confidence);

public sealed record StatementExtractionDto(
    string Source, string Model, DateOnly? PeriodFrom, DateOnly? PeriodTo,
    Dictionary<string, StatementFieldDto> Fields, List<string> Warnings);
