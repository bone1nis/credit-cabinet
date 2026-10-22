using System.Text.Json;
using System.Text.Json.Nodes;
using CreditCabinet.Api.Integrations;

namespace CreditCabinet.Api.Features.Chat;

public static class ChatResponseValidator
{
    public static void Validate(JsonElement root, ChatContext context)
    {
        if (root.ValueKind != JsonValueKind.Object || Text(root, "schema_version", 10) != "1.0"
            || Text(root, "context_id", 80) != context.Id) Fail();
        var mode = Text(root, "mode", 20);
        var intent = Text(root, "intent", 40);
        if (!ChatMapper.Intents.Contains(intent)) Fail();
        var model = OptionalText(root, "model", 200);
        var modelIntent = OptionalText(root, "model_intent", 40);
        if (modelIntent is not null && !ChatMapper.Intents.Contains(modelIntent)) Fail();
        var reason = OptionalText(root, "fallback_reason", 40);
        if (mode == "llm")
        {
            if (model is null || reason is not null || modelIntent != intent) Fail();
        }
        else if (mode == "template")
        {
            if (reason is not ("disabled" or "unavailable" or "invalid_output" or "busy" or "routing_conflict")) Fail();
            if (reason == "routing_conflict" ? model is null || modelIntent is null || modelIntent == intent : model is not null || modelIntent is not null) Fail();
        }
        else Fail();
        Text(root, "answer", 40000);
        Strings(root, "suggested_questions", 4, 200);
        Strings(root, "warnings", 35, 1200);
        if (root.GetProperty("requires_human").ValueKind is not (JsonValueKind.True or JsonValueKind.False)) Fail();
        var citations = root.GetProperty("citations");
        if (citations.ValueKind != JsonValueKind.Array || citations.GetArrayLength() > 160) Fail();
        foreach (var citation in citations.EnumerateArray())
        {
            var path = Text(citation, "path", 240);
            var expected = context.Payload;
            foreach (var part in path.Split('.'))
            {
                if (expected.ValueKind == JsonValueKind.Object && expected.TryGetProperty(part, out var property)) expected = property;
                else if (expected.ValueKind == JsonValueKind.Array && int.TryParse(part, out var index) && index >= 0 && index < expected.GetArrayLength()) expected = expected[index];
                else { Fail(); return; }
            }
            if (!JsonNode.DeepEquals(JsonNode.Parse(expected.GetRawText()), JsonNode.Parse(citation.GetProperty("value").GetRawText()))) Fail();
        }
    }

    private static string Text(JsonElement parent, string key, int max)
    {
        var value = parent.GetProperty(key);
        if (value.ValueKind != JsonValueKind.String || value.GetString()!.Length is 0 || value.GetString()!.Length > max) Fail();
        return value.GetString()!;
    }

    private static string? OptionalText(JsonElement parent, string key, int max) =>
        parent.GetProperty(key).ValueKind == JsonValueKind.Null ? null : Text(parent, key, max);

    private static void Strings(JsonElement parent, string key, int max, int length)
    {
        var list = parent.GetProperty(key);
        if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() > max) Fail();
        foreach (var item in list.EnumerateArray())
            if (item.ValueKind != JsonValueKind.String || item.GetString()!.Length is 0 || item.GetString()!.Length > length) Fail();
    }

    private static void Fail() => throw new MlUnavailableException("Помощник вернул некорректный ответ. Попробуйте позже.");
}
