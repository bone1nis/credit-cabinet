using System.Text.Json.Serialization;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Applications;

[JsonConverter(typeof(SnakeEnumConverter<OfferAnswer>))]
public enum OfferAnswer
{
    Accept,
    Decline,
}
