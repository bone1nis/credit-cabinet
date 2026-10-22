using System.Text.Json.Serialization;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Decisioning;

/// <summary>Исход решения: его выбирает аналитик или движок решений.</summary>
[JsonConverter(typeof(SnakeEnumConverter<DecisionKind>))]
public enum DecisionKind
{
    Approve,
    CounterOffer,
    RequestDocuments,
    Decline,
}
