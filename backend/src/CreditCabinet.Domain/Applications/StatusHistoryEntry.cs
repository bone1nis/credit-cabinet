namespace CreditCabinet.Domain.Applications;

public sealed class StatusHistoryEntry
{
    public long Id { get; init; }
    public Guid ApplicationId { get; init; }
    public DateTime At { get; init; }
    public string Actor { get; init; } = "";
    public ApplicationStatus? From { get; init; }
    public ApplicationStatus To { get; init; }
    public string Text { get; init; } = "";
}
