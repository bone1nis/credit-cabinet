using System.Text.Json.Serialization;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Applications;

[JsonConverter(typeof(SnakeEnumConverter<DocumentKey>))]
public enum DocumentKey
{
    Invoice,
    Statement,
    Reports,
    Lease,
    Osv,
}
