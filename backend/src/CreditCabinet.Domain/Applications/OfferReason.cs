using System.Text.Json.Serialization;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Applications;

[JsonConverter(typeof(SnakeEnumConverter<OfferReason>))]
public enum OfferReason
{
    Revenue,
    Dti,
    History,
}
