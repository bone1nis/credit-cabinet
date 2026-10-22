namespace CreditCabinet.Domain.Applications;

public sealed class Decline
{
    public List<DeclineReason> Reasons { get; init; } = [];
    public string Comment { get; init; } = "";
}
