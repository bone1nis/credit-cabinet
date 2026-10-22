namespace CreditCabinet.Domain.Operations;

/// <summary>Журнал уже выполненных команд: повтор с тем же Idempotency-Key не создаёт дубликатов.</summary>
public sealed class OperationRecord
{
    public Guid UserId { get; init; }
    public string Key { get; init; } = "";
    public Guid ApplicationId { get; init; }
    public int ResultVersion { get; init; }
    public DateTime CreatedAt { get; init; }
}
