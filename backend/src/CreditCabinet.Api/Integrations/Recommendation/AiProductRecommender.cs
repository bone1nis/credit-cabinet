using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Domain.Catalog;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Integrations.Recommendation;

/// <summary>
/// Подбор продукта внешним ИИ-сервисом: <c>POST {BaseUrl}/recommend</c> с текстом цели и списком продуктов каталога.
/// Ответ — недоверенный ввод: принимается только код из отправленного списка, confidence 0..1 и короткая причина.
/// Любое нарушение — <see cref="MlUnavailableException"/> (вызывающий откатывается на заглушку).
/// </summary>
public sealed class AiProductRecommender(HttpClient http, IOptions<RecommendationOptions> options, LoanCatalog catalog)
{
    public const int MaxReasonLength = 300;
    private const int MaxResponseBytes = 16 * 1024;

    public async Task<ProductRecommendation> RecommendAsync(string purposeText, CancellationToken ct)
    {
        var o = options.Value;
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(o.TimeoutSeconds));
        var products = new JsonArray(catalog.All.Select(p => (JsonNode)new JsonObject
        {
            ["code"] = p.Id, ["name"] = p.Name, ["purposes"] = new JsonArray(p.Purposes.Select(x => (JsonNode)JsonValue.Create(x)!).ToArray()),
        }).ToArray());
        var body = new JsonObject { ["schema_version"] = "1.0", ["purpose_text"] = purposeText, ["products"] = products };
        using var content = new ByteArrayContent(JsonSerializer.SerializeToUtf8Bytes(body));
        content.Headers.ContentType = new MediaTypeHeaderValue("application/json") { CharSet = "utf-8" };
        using var request = new HttpRequestMessage(HttpMethod.Post, "recommend") { Content = content };
        if (!string.IsNullOrEmpty(o.ServiceToken)) request.Headers.Authorization = new("Bearer", o.ServiceToken);
        try
        {
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, deadline.Token);
            if (!response.IsSuccessStatusCode) throw new MlUnavailableException("Сервис подбора вернул ошибку.");
            await using var stream = await response.Content.ReadAsStreamAsync(deadline.Token);
            using var buffer = new MemoryStream();
            var chunk = new byte[4096];
            int count;
            while ((count = await stream.ReadAsync(chunk, deadline.Token)) > 0)
            {
                if (buffer.Length + count > MaxResponseBytes) throw new MlUnavailableException("Ответ сервиса подбора слишком большой.");
                buffer.Write(chunk, 0, count);
            }
            using var json = JsonDocument.Parse(buffer.ToArray());
            return Validate(json.RootElement);
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or InvalidOperationException or FormatException or KeyNotFoundException
            || e is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new MlUnavailableException("Не удалось получить ответ сервиса подбора.", e);
        }
    }

    private ProductRecommendation Validate(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object) throw Bad();
        var code = root.GetProperty("product_code");
        var confidence = root.GetProperty("confidence");
        var reason = root.GetProperty("reason");
        if (code.ValueKind != JsonValueKind.String || catalog.Find(code.GetString()) is null) throw Bad();
        if (confidence.ValueKind != JsonValueKind.Number || !confidence.TryGetDouble(out var c) || double.IsNaN(c) || c is < 0 or > 1) throw Bad();
        if (reason.ValueKind != JsonValueKind.String) throw Bad();
        var text = reason.GetString()!.Trim();
        if (text.Length is 0 or > MaxReasonLength || text.Any(char.IsControl)) throw Bad();
        return new(code.GetString()!, c, text.TrimEnd('.'), "ai");
    }

    private static MlUnavailableException Bad() => new("Сервис подбора вернул некорректный ответ.");
}
