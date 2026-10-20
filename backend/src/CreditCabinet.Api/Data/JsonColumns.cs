using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace CreditCabinet.Api.Data;

/// <summary>Составные значения заявки хранятся одним текстовым JSON-столбцом.</summary>
public static class JsonColumns
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.General);

    private static string ToJson<T>(T value) => JsonSerializer.Serialize(value, Options);
    private static T FromJson<T>(string json) => JsonSerializer.Deserialize<T>(json, Options)!;

    public static PropertyBuilder<T> HasJsonConversion<T>(this PropertyBuilder<T> builder) where T : class?
    {
        var converter = new ValueConverter<T, string>(v => ToJson(v), s => FromJson<T>(s));
        // Значения изменяются «на месте» (List.Add, свойства) — сравниваем по сериализованному виду.
        var comparer = new ValueComparer<T>(
            (a, b) => ToJson(a) == ToJson(b),
            v => ToJson(v).GetHashCode(),
            v => FromJson<T>(ToJson(v)));
        return builder.HasConversion(converter, comparer);
    }
}

public sealed class UtcDateTimeConverter()
    : ValueConverter<DateTime, DateTime>(v => v.ToUniversalTime(), v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

public sealed class NullableUtcDateTimeConverter()
    : ValueConverter<DateTime?, DateTime?>(
        v => v.HasValue ? v.Value.ToUniversalTime() : v,
        v => v.HasValue ? DateTime.SpecifyKind(v.Value, DateTimeKind.Utc) : v);
