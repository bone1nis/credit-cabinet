namespace CreditCabinet.Domain.Applications;

/// <summary>Состояние автоматической обработки, когда внешний сервис временно недоступен.</summary>
public sealed class ProcessingState
{
    public string Message { get; init; } = "";
    public int Attempts { get; init; }
    public DateTime NextAttemptAt { get; init; }
}
