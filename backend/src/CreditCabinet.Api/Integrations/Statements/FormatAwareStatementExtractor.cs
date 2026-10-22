namespace CreditCabinet.Api.Integrations.Statements;

/// <summary>
/// Файлы в формате «1CClientBankExchange» разбираются встроенным парсером (без ML) независимо от режима DocumentExtraction;
/// остальные документы передаются настроенному обработчику (HTTP или «отключено»).
/// </summary>
public sealed class FormatAwareStatementExtractor(IStatementExtractor inner) : IStatementExtractor
{
    public async Task<StatementExtraction> ExtractAsync(Stream file, string name, string mimeType, CancellationToken ct)
    {
        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();
        if (ClientBankStatementParser.LooksLike(bytes)) return ClientBankStatementParser.Parse(bytes);
        buffer.Position = 0;
        return await inner.ExtractAsync(buffer, name, mimeType, ct);
    }
}
