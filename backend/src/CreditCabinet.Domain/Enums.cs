using System.Text.Json;
using System.Text.Json.Serialization;

namespace CreditCabinet.Domain;

/// <summary>Строковый enum в snake_case: NeedDocs → "need_docs". Тот же формат у frontend и ML-сервисов.</summary>
public sealed class SnakeEnumConverter<T>() : JsonStringEnumConverter<T>(JsonNamingPolicy.SnakeCaseLower)
    where T : struct, Enum
{
}

public static class Snake
{
    public static string Name<T>(T value) where T : struct, Enum =>
        JsonNamingPolicy.SnakeCaseLower.ConvertName(value.ToString());

    public static bool TryParse<T>(string? text, out T value) where T : struct, Enum
    {
        foreach (var candidate in Enum.GetValues<T>())
        {
            if (string.Equals(Name(candidate), text, StringComparison.OrdinalIgnoreCase))
            {
                value = candidate;
                return true;
            }
        }
        value = default;
        return false;
    }
}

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

[JsonConverter(typeof(SnakeEnumConverter<UserRole>))]
public enum UserRole
{
    Client,
    BankAnalyst,
}

[JsonConverter(typeof(SnakeEnumConverter<DocumentKey>))]
public enum DocumentKey
{
    Invoice,
    Statement,
    Reports,
    Lease,
    Osv,
}

[JsonConverter(typeof(SnakeEnumConverter<OfferReason>))]
public enum OfferReason
{
    Revenue,
    Dti,
    History,
}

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

/// <summary>Исход решения: его выбирает аналитик или движок решений.</summary>
[JsonConverter(typeof(SnakeEnumConverter<DecisionKind>))]
public enum DecisionKind
{
    Approve,
    CounterOffer,
    RequestDocuments,
    Decline,
}

[JsonConverter(typeof(SnakeEnumConverter<OfferAnswer>))]
public enum OfferAnswer
{
    Accept,
    Decline,
}

[JsonConverter(typeof(SnakeEnumConverter<RiskLevel>))]
public enum RiskLevel
{
    Low,
    Medium,
    High,
}

[JsonConverter(typeof(SnakeEnumConverter<AttachmentOrigin>))]
public enum AttachmentOrigin
{
    Application,
    StatementAutofill,
    Requested,
}

[JsonConverter(typeof(SnakeEnumConverter<CompanyStatus>))]
public enum CompanyStatus
{
    Active,
    Liquidating,
    Liquidated,
    Bankrupt,
}

[JsonConverter(typeof(SnakeEnumConverter<CompanySource>))]
public enum CompanySource
{
    Registry,
    Manual,
}
