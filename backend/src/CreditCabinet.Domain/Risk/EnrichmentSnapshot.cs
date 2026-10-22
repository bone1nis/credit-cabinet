namespace CreditCabinet.Domain.Risk;

public sealed record EnrichmentSnapshot
{
    public RegistryRecord? Registry { get; init; }
    public CreditHistoryRecord? CreditHistory { get; init; }
    public DateTime At { get; init; }
    /// <summary>"ml-services" или "stub" — откуда взяты данные.</summary>
    public string Source { get; init; } = "";
}
