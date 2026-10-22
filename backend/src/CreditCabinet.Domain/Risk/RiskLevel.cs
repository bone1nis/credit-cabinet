using System.Text.Json.Serialization;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Risk;

[JsonConverter(typeof(SnakeEnumConverter<RiskLevel>))]
public enum RiskLevel
{
    Low,
    Medium,
    High,
}
