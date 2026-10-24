namespace CreditCabinet.Api.Integrations.AccountStatements;

/// <summary>
/// Обороты по расчётному счёту компании в Альфа-Банке за последние 12 месяцев — файл выписки в формате 1CClientBankExchange.
/// null — оборотов для этого ИНН нет (счёт в другом банке). Как ЕГРЮЛ и БКИ: Stub — синтетика для демо-компаний, Http — на будущее.
/// </summary>
public interface IAccountStatementClient
{
    Task<byte[]?> FetchAsync(string inn, CancellationToken ct);
}

/// <summary>Синтетические обороты демо-компаний (встроенные ресурсы) — смоделированная интеграция, не настоящие данные банка.</summary>
public sealed class StubAccountStatementClient : IAccountStatementClient
{
    public async Task<byte[]?> FetchAsync(string inn, CancellationToken ct)
    {
        if (inn.Length is not (10 or 12) || !inn.All(char.IsAsciiDigit)) return null;
        await using var stream = typeof(StubAccountStatementClient).Assembly.GetManifestResourceStream($"account-statement-{inn}.txt");
        if (stream is null) return null;
        using var buffer = new MemoryStream();
        await stream.CopyToAsync(buffer, ct);
        return buffer.ToArray();
    }
}

/// <summary>Будущая интеграция: GET {Services.BaseUrl}/account-statements/{inn} → text/plain файл 1С; 404 — оборотов нет. Ошибки не подменяются заглушкой.</summary>
public sealed class HttpAccountStatementClient(HttpClient http) : IAccountStatementClient
{
    public async Task<byte[]?> FetchAsync(string inn, CancellationToken ct)
    {
        try
        {
            using var response = await http.GetAsync($"account-statements/{Uri.EscapeDataString(inn)}", ct);
            if (response.StatusCode == System.Net.HttpStatusCode.NotFound) return null;
            if (!response.IsSuccessStatusCode) throw new MlUnavailableException("Сервис оборотов по счёту временно недоступен. Загрузите файл выписки.");
            return await response.Content.ReadAsByteArrayAsync(ct);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            throw new MlUnavailableException("Сервис оборотов по счёту временно недоступен. Загрузите файл выписки.", e);
        }
    }
}
