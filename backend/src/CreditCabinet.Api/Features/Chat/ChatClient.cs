using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Chat.Commands;
using CreditCabinet.Api.Integrations;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Chat;

public sealed class ChatClient(HttpClient http, IOptions<ChatOptions> options)
{
    public async Task<ChatResult> AnswerAsync(ChatCommand command, ChatContext context, CancellationToken ct)
    {
        if (options.Value.Mode != "Http") throw new MlUnavailableException("Помощник отключён. Результаты заявки доступны на странице.");
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(options.Value.TimeoutSeconds));
        var token = deadline.Token;
        var payload = new JsonObject { ["schema_version"] = "1.0", ["question"] = command.Question,
            ["context"] = JsonNode.Parse(context.Payload.GetRawText()),
            ["history"] = new JsonArray(command.History.Select(h => (JsonNode)new JsonObject
            { ["context_id"] = h.ContextId, ["question"] = h.Question, ["intent"] = h.Intent }).ToArray()) };
        var bytes = JsonSerializer.SerializeToUtf8Bytes(payload);
        if (bytes.Length > 131072) throw new MlUnavailableException("Контекст слишком большой для помощника. Результаты доступны на странице.");
        using var content = new ByteArrayContent(bytes);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/json") { CharSet = "utf-8" };
        using var request = new HttpRequestMessage(HttpMethod.Post, "api/v1/chat") { Content = content };
        if (!string.IsNullOrEmpty(options.Value.ServiceToken)) request.Headers.Authorization = new("Bearer", options.Value.ServiceToken);
        try
        {
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, token);
            if (!response.IsSuccessStatusCode) throw new MlUnavailableException("Помощник временно недоступен. Попробуйте позже.");
            await using var stream = await response.Content.ReadAsStreamAsync(token);
            using var buffer = new MemoryStream();
            var chunk = new byte[8192];
            int count;
            while ((count = await stream.ReadAsync(chunk, token)) > 0)
            {
                if (buffer.Length + count > 1024 * 1024) throw new MlUnavailableException("Ответ помощника слишком большой.");
                await buffer.WriteAsync(chunk.AsMemory(0, count), token);
            }
            using var json = JsonDocument.Parse(buffer.ToArray());
            ChatResponseValidator.Validate(json.RootElement, context);
            return new(json.RootElement.Clone());
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or InvalidOperationException or FormatException or KeyNotFoundException
            || e is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new MlUnavailableException("Не удалось получить ответ помощника. Результаты доступны на странице.", e);
        }
    }
}
