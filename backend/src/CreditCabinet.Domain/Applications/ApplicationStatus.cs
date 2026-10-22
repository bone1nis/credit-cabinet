using System.Text.Json.Serialization;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Applications;

/// <summary>14 статусов из модели процесса (docs/02 handoff, продуктовая сводка).</summary>
[JsonConverter(typeof(SnakeEnumConverter<ApplicationStatus>))]
public enum ApplicationStatus
{
    Draft,
    Submitted,
    Completeness,
    NeedDocs,
    Enrichment,
    Scoring,
    Decision,
    ManualReview,
    Approved,
    CounterOffer,
    Declined,
    Signing,
    Issued,
    Closed,
}
