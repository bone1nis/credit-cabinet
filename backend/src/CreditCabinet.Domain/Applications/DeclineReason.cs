using System.Text.Json.Serialization;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Applications;

[JsonConverter(typeof(SnakeEnumConverter<DeclineReason>))]
public enum DeclineReason
{
    Revenue,
    Dti,
    History,
    Documents,
    CompanyStatus,
    Overdue,
    BusinessAge,
    LowScore,
}
