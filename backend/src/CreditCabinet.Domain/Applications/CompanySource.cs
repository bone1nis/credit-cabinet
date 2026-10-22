using System.Text.Json.Serialization;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Applications;

[JsonConverter(typeof(SnakeEnumConverter<CompanySource>))]
public enum CompanySource
{
    Registry,
    Manual,
}
