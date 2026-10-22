using System.Text.Json;
using CreditCabinet.Api.Integrations;

namespace CreditCabinet.Api.Features.Cashflow;

/// <summary>ML-ответ — недоверенный ввод; никакие решения из него не используются.</summary>
public static class CashflowResponseValidator
{
    public static void Validate(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object || Text(root, "schema_version") != "1.0"
            || Text(root, "data_origin") is not ("synthetic" or "user_provided_unverified")) Fail();
        var status = Text(root, "status");
        var model = Object(root, "model");
        var mode = Text(model, "mode");
        if (mode is not ("unavailable" or "aggregate_estimate" or "history_forecast")) Fail();
        Strings(root, "warnings", 100);
        Strings(root, "limitations", 100);
        if (status == "insufficient_data")
        {
            if (mode != "unavailable" || root.GetProperty("baseline").ValueKind != JsonValueKind.Null
                || root.GetProperty("scenario").ValueKind != JsonValueKind.Null) Fail();
        }
        else if (status == "ok" && mode != "unavailable")
        {
            foreach (var name in new[] { "baseline", "scenario" })
            {
                var projection = Object(root, name);
                foreach (var key in new[] { "minimum_balance", "closing_balance", "min_operating_headroom", "min_payment_reserve" })
                    Money(projection, key, nullable: key.StartsWith("min_"));
                foreach (var key in new[] { "cash_gap", "loan_payment", "gap_days", "receipts_after_horizon", "delayed_amount" })
                    Money(projection, key, nonnegative: true);
                var firstGap = projection.GetProperty("first_gap_date");
                if (firstGap.ValueKind != JsonValueKind.Null) Date(firstGap);
                foreach (var day in Array(projection, "daily", 800))
                {
                    Date(day.GetProperty("date"));
                    Money(day, "balance");
                }
                foreach (var month in Array(projection, "monthly", 25))
                {
                    if (!DateOnly.TryParseExact(Text(month, "month") + "-01", "yyyy-MM-dd", out _)) Fail();
                    foreach (var key in new[] { "income", "expense", "existing_payment", "loan_payment" }) Money(month, key, nonnegative: true);
                    foreach (var key in new[] { "min_balance", "closing_balance", "operating_headroom", "payment_reserve" }) Money(month, key);
                    if (month.GetProperty("is_partial").ValueKind is not (JsonValueKind.True or JsonValueKind.False)) Fail();
                }
            }
            var delta = Object(root, "delta");
            foreach (var key in new[] { "minimum_balance", "cash_gap", "closing_balance", "loan_payment" }) Money(delta, key);
            Strings(root, "assumptions", 100);
        }
        else Fail();
        foreach (var signal in Array(root, "signals", 10))
        {
            Text(signal, "id");
            if (Text(signal, "kind") is not ("income_drop" or "expense_growth" or "client_concentration" or "large_transaction")) Fail();
            if (Text(signal, "reliability") is not ("low" or "medium" or "high")) Fail();
            Text(signal, "explanation");
            Text(signal, "reliability_note");
            var period = signal.GetProperty("period");
            if (period.ValueKind == JsonValueKind.Object)
            {
                Date(period.GetProperty("from")); Date(period.GetProperty("to"));
            }
            else if (period.ValueKind != JsonValueKind.String || period.GetString()!.Length > 20) Fail();
            Strings(Object(signal, "evidence"), "transaction_ids", 30);
        }
        foreach (var recommendation in Array(root, "recommendations", 10))
        { Text(recommendation, "source"); Text(recommendation, "text"); }
    }

    private static JsonElement Object(JsonElement parent, string key)
    {
        var value = parent.GetProperty(key);
        if (value.ValueKind != JsonValueKind.Object) Fail();
        return value;
    }

    private static string Text(JsonElement parent, string key)
    {
        var value = parent.GetProperty(key);
        if (value.ValueKind != JsonValueKind.String || value.GetString()!.Length is 0 or > 4000) Fail();
        return value.GetString()!;
    }

    private static JsonElement.ArrayEnumerator Array(JsonElement parent, string key, int max)
    {
        var value = parent.GetProperty(key);
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() > max) Fail();
        return value.EnumerateArray();
    }

    private static void Strings(JsonElement parent, string key, int max)
    {
        foreach (var item in Array(parent, key, max))
            if (item.ValueKind != JsonValueKind.String || item.GetString()!.Length > 4000) Fail();
    }

    private static void Money(JsonElement parent, string key, bool nonnegative = false, bool nullable = false)
    {
        var value = parent.GetProperty(key);
        if (nullable && value.ValueKind == JsonValueKind.Null) return;
        if (!value.TryGetDecimalSafe(out var amount) || amount is < -1e24m or > 1e24m || nonnegative && amount < 0) Fail();
    }

    private static void Date(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.String || !DateOnly.TryParseExact(value.GetString(), "yyyy-MM-dd", out _)) Fail();
    }

    private static void Fail() => throw new MlUnavailableException("Сервис краш-теста нарушил контракт ответа.");
}
