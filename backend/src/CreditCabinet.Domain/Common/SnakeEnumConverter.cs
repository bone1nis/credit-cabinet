using System.Text.Json;
using System.Text.Json.Serialization;

namespace CreditCabinet.Domain.Common;

/// <summary>Строковый enum в snake_case: NeedDocs → "need_docs". Тот же формат у frontend и ML-сервисов.</summary>
public sealed class SnakeEnumConverter<T>() : JsonStringEnumConverter<T>(JsonNamingPolicy.SnakeCaseLower)
    where T : struct, Enum
{
}
