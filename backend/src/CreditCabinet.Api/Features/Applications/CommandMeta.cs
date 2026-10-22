namespace CreditCabinet.Api.Features.Applications;

/// <param name="ExpectedVersion">Заголовок If-Match: версия, на которой основано действие.</param>
/// <param name="OperationId">Заголовок Idempotency-Key: повтор с тем же ключом не создаёт дубликатов.</param>
public sealed record CommandMeta(int? ExpectedVersion, string? OperationId)
{
    /// <summary>Читает версию из If-Match и ключ идемпотентности из Idempotency-Key.</summary>
    public static CommandMeta From(HttpRequest request)
    {
        var raw = request.Headers.IfMatch.ToString().Trim();
        if (raw.StartsWith("W/", StringComparison.Ordinal)) raw = raw[2..];
        int? version = int.TryParse(raw.Trim('"'), out var v) ? v : null;
        var key = request.Headers["Idempotency-Key"].ToString().Trim();
        return new CommandMeta(version, key.Length == 0 ? null : key[..Math.Min(key.Length, 200)]);
    }
}
