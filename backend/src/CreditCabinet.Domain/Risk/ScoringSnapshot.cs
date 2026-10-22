namespace CreditCabinet.Domain.Risk;

public sealed class ScoringSnapshot
{
    public int Score { get; init; }
    public RiskLevel RiskLevel { get; init; }
    public double ProbabilityOfDefault { get; init; }
    public List<ScoreFactor> Factors { get; init; } = [];
    public string ModelVersion { get; init; } = "";
    /// <summary>true — значение дала заглушка backend, а не ML-сервис.</summary>
    public bool IsStub { get; init; }
    public DateTime At { get; init; }
}
