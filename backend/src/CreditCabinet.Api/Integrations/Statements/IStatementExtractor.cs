namespace CreditCabinet.Api.Integrations.Statements;

public interface IStatementExtractor
{
    Task<StatementExtraction> ExtractAsync(Stream file, string name, string mimeType, CancellationToken ct);
}
