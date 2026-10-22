namespace CreditCabinet.Domain.Risk;

public sealed class ScoreFactor
{
    public string Feature { get; init; } = "";
    /// <summary>positive или negative.</summary>
    public string Impact { get; init; } = "";
    public string Text { get; init; } = "";
}
