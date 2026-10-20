using System.Net.Http.Headers;
using System.Net.Http.Json;
using CreditCabinet.Api.Integrations.Http;
using CreditCabinet.Api.Services;

namespace CreditCabinet.Api.Integrations;

/// <summary>Предложенные значения, а не изменения анкеты. null означает «не удалось определить».</summary>
public sealed record ExtractedStatementField(long? Value, string? Evidence, int? Page, double? Confidence);
public sealed record StatementExtraction(
    string Source, string Model, DateOnly? PeriodFrom, DateOnly? PeriodTo,
    Dictionary<string, ExtractedStatementField> Fields, List<string> Warnings);

public interface IStatementExtractor
{
    Task<StatementExtraction> ExtractAsync(Stream file, string name, string mimeType, CancellationToken ct);
}

public sealed class DisabledStatementExtractor : IStatementExtractor
{
    public Task<StatementExtraction> ExtractAsync(Stream file, string name, string mimeType, CancellationToken ct) =>
        throw new ApiException(503, "extraction_disabled", "Автозаполнение из документов пока не подключено. Выписка сохранена — заполните показатели вручную.");
}

/// <summary>Один необязательный обработчик ML-команды: принимает файл и возвращает поля с источниками.</summary>
public sealed class StatementExtractionHttpClient(HttpClient http) : IStatementExtractor
{
    public async Task<StatementExtraction> ExtractAsync(Stream file, string name, string mimeType, CancellationToken ct)
    {
        try
        {
            using var body = new MultipartFormDataContent();
            var content = new StreamContent(file);
            content.Headers.ContentType = new MediaTypeHeaderValue(mimeType);
            body.Add(content, "file", name);
            using var response = await http.PostAsync("/documents/statement", body, ct);
            if (response.StatusCode == System.Net.HttpStatusCode.UnprocessableEntity)
                throw new ApiException(422, "document_unreadable", "Не удалось прочитать выписку. Попробуйте PDF с текстовым слоем или заполните поля вручную.");
            response.EnsureSuccessStatusCode();
            var result = await response.Content.ReadFromJsonAsync<StatementExtraction>(MlHttp.Json, ct);
            return Validate(result);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (ApiException) { throw; }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException or InvalidDataException)
        {
            throw new ApiException(503, "extraction_unavailable", "Не удалось получить данные из выписки. Файл сохранён; повторите распознавание или заполните поля вручную.");
        }
    }

    public static StatementExtraction Validate(StatementExtraction? result)
    {
        if (result is null || result.Source != "model" || string.IsNullOrWhiteSpace(result.Model) || result.Model.Length > 200 || result.Fields is null || result.Warnings is null)
            throw new InvalidDataException("Некорректный результат извлечения");
        var keys = new[] { "revenue", "expenses", "payments" };
        if (result.Fields.Count != keys.Length || keys.Any(k => !result.Fields.ContainsKey(k)) || result.Warnings.Count > 20 || result.Warnings.Any(w => w is null || w.Length > 1000))
            throw new InvalidDataException("Некорректные поля извлечения");
        if ((result.PeriodFrom is null) != (result.PeriodTo is null) || result.PeriodFrom > result.PeriodTo)
            throw new InvalidDataException("Некорректный период");
        foreach (var value in result.Fields.Values)
        {
            if (value is null || value.Value is < 0 or > 1_000_000_000_000 || value.Page is <= 0 || value.Confidence is { } confidence && (!double.IsFinite(confidence) || confidence is < 0 or > 1) || value.Evidence?.Length > 2000)
                throw new InvalidDataException("Некорректное значение");
            if (value.Value is not null && string.IsNullOrWhiteSpace(value.Evidence))
                throw new InvalidDataException("Нет ссылки на источник значения");
        }
        // Короткую/неизвестную выписку не превращаем в годовую отчётность и не экстраполируем.
        if (result.Fields["revenue"].Value is not null || result.Fields["expenses"].Value is not null)
        {
            if (result.PeriodFrom is not { } from || result.PeriodTo is not { } to || from.Year >= 9999 || from.AddYears(1).AddDays(-1) != to)
                throw new InvalidDataException("Для годовых показателей нужен полный период 12 месяцев");
        }
        return result;
    }
}
