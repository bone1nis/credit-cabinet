using System.Text.Json.Serialization;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Risk;

[JsonConverter(typeof(SnakeEnumConverter<CompanyStatus>))]
public enum CompanyStatus
{
    Active,
    Liquidating,
    Liquidated,
    Bankrupt,
}
