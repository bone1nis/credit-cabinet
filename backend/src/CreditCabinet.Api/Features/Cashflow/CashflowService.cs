using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Cashflow.Commands;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Domain.Common;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Cashflow;

/// <summary>Сценарный калькулятор. Не читает и не изменяет заявки, скоринг, оферты и статусы.</summary>
public sealed class CashflowService(HttpClient http, IOptions<CashflowOptions> options)
{
    public async Task<CashflowResult> AnalyzeAsync(CashflowCommand command, CancellationToken ct)
    {
        if (options.Value.Mode != "Http")
            throw new MlUnavailableException("Кредитный краш-тест отключён. Анкету можно заполнить вручную.");
        try
        {
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
            deadline.CancelAfter(TimeSpan.FromSeconds(options.Value.TimeoutSeconds));
            var token = deadline.Token;
            // The small stdlib Python adapter requires Content-Length, not chunked transfer.
            var content = new ByteArrayContent(JsonSerializer.SerializeToUtf8Bytes(command.FinancialData));
            content.Headers.ContentType = new MediaTypeHeaderValue("application/json") { CharSet = "utf-8" };
            using var request = new HttpRequestMessage(HttpMethod.Post, "api/v1/analyze") { Content = content };
            // Bound the response BEFORE buffering JSON, including a chunked response without Content-Length.
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, token);
            await using var input = await response.Content.ReadAsStreamAsync(token);
            using var buffer = new MemoryStream();
            var chunk = new byte[8192];
            int count;
            while ((count = await input.ReadAsync(chunk, token)) > 0)
            {
                if (buffer.Length + count > 4 * 1024 * 1024)
                    throw new MlUnavailableException("Сервис краш-теста вернул слишком большой ответ.");
                await buffer.WriteAsync(chunk.AsMemory(0, count), token);
            }
            using var json = JsonDocument.Parse(buffer.ToArray());
            if (response.StatusCode == HttpStatusCode.UnprocessableEntity)
            {
                var message = json.RootElement.TryGetProperty("error", out var error)
                    && error.ValueKind == JsonValueKind.Object && error.TryGetProperty("message", out var text)
                    && text.ValueKind == JsonValueKind.String ? text.GetString() : null;
                throw DomainException.Validation("financialData", message is { Length: > 0 and <= 500 }
                    ? message : "Проверьте финансовые данные для краш-теста.");
            }
            if (!response.IsSuccessStatusCode)
                throw new MlUnavailableException("Сервис краш-теста временно недоступен.");
            CashflowResponseValidator.Validate(json.RootElement);
            return new CashflowResult(json.RootElement.Clone());
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or InvalidOperationException or FormatException or KeyNotFoundException
                                  || e is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new MlUnavailableException("Не удалось получить корректный расчёт краш-теста.", e);
        }
    }
}
