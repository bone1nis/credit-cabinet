namespace CreditCabinet.Domain.Navigator;

public sealed record NavigatorData
{
    public List<NavigatorResponse> Responses { get; init; } = [];
    public int SchemaVersion { get; init; } = 1;
    public NavigatorSnapshot? Current { get; init; }
    public List<NavigatorSnapshot> Previous { get; init; } = [];
}
