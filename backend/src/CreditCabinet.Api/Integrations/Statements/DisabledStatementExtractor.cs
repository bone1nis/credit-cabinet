using CreditCabinet.Api.Common;

namespace CreditCabinet.Api.Integrations.Statements;

public sealed class DisabledStatementExtractor : IStatementExtractor
{
    public Task<StatementExtraction> ExtractAsync(Stream file, string name, string mimeType, CancellationToken ct) =>
        throw new ApiException(503, "extraction_disabled", "Автозаполнение из документов пока не подключено. Выписка сохранена — заполните показатели вручную.");
}
