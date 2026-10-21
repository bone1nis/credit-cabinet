using System.Globalization;
using System.Text;
using CreditCabinet.Api.Services;

namespace CreditCabinet.Api.Integrations;

/// <summary>
/// Детерминированный разбор выписки в текстовом формате обмена «1CClientBankExchange» (клиент-банк, версии 1.01–1.03).
/// Читает фактическое содержимое файла; модель и OCR не используются, поэтому источник результата — <c>parser</c>.
/// Классификация операций консервативна: неоднозначное исключается из выручки и расходов и сообщается в предупреждениях.
/// </summary>
public static class ClientBankStatementParser
{
    public const string Header = "1CClientBankExchange";
    public const string Source = "parser";
    public const string ParserId = "1cclientbankexchange-rules-v1";

    private static readonly string[] CreditExclusions =
        ["возврат", "займ", "заём", "кредит", "взнос", "пополнение", "собственных средств", "между своими счетами", "перевод собственных"];
    private static readonly string[] LoanPayment =
        ["погашение кредита", "погашение займа", "по кредитному договору", "процент по кредит", "проценты по кредит", "погашение основного долга"];
    private static readonly string[] OwnerWithdrawal =
        ["собственнику", "учредителю", "дивиденд", "вывод средств", "выплата собственнику"];

    static ClientBankStatementParser() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    /// <summary>Файл начинается с признака формата (после необязательной метки BOM).</summary>
    public static bool LooksLike(ReadOnlySpan<byte> data)
    {
        if (data.Length >= 3 && data[0] == 0xEF && data[1] == 0xBB && data[2] == 0xBF) data = data[3..];
        var header = Encoding.ASCII.GetBytes(Header);
        return data.Length >= header.Length && data[..header.Length].SequenceEqual(header);
    }

    private sealed record Doc(string Number, DateOnly? Date, decimal Amount, string PayerAccount, string PayerInn,
        string ReceiverAccount, string ReceiverInn, string Purpose);

    private sealed record Op(string Number, decimal Amount);

    public static StatementExtraction Parse(byte[] data)
    {
        if (!LooksLike(data)) throw Unreadable("Файл не похож на выписку в формате 1CClientBankExchange.");
        var text = Decode(data);
        var header = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        Dictionary<string, string>? section = null;
        var balance = new List<Dictionary<string, string>>();
        var docs = new List<Dictionary<string, string>>();
        var accounts = new List<string>();
        string? current = null;
        foreach (var raw in text.Split('\n'))
        {
            var line = raw.Trim('\r', ' ', '\t', '﻿');
            if (line.Length == 0) continue;
            var (key, value) = Split(line);
            if (key.Equals("КонецФайла", StringComparison.OrdinalIgnoreCase)) break;
            if (key.Equals("СекцияРасчСчет", StringComparison.OrdinalIgnoreCase)) { section = []; current = "balance"; continue; }
            if (key.Equals("КонецРасчСчет", StringComparison.OrdinalIgnoreCase)) { if (section is not null) balance.Add(section); section = null; current = null; continue; }
            if (key.Equals("СекцияДокумент", StringComparison.OrdinalIgnoreCase)) { section = []; current = "doc"; continue; }
            if (key.Equals("КонецДокумента", StringComparison.OrdinalIgnoreCase)) { if (section is not null) docs.Add(section); section = null; current = null; continue; }
            if (current is not null && section is not null) section[key] = value;
            else if (current is null)
            {
                if (key.Equals("РасчСчет", StringComparison.OrdinalIgnoreCase)) accounts.Add(value);
                header[key] = value;
            }
        }
        if (docs.Count == 0) throw Unreadable("В файле нет платёжных документов (секций СекцияДокумент).");

        var summary = balance.FirstOrDefault();
        var ours = (summary is not null && summary.TryGetValue("РасчСчет", out var acc) ? acc : accounts.FirstOrDefault())?.Trim();
        if (string.IsNullOrEmpty(ours)) throw Unreadable("Не указан расчётный счёт (РасчСчет): неизвестно, какие операции входящие и исходящие.");

        var from = Date(summary, "ДатаНачала") ?? Date(header, "ДатаНачала");
        var to = Date(summary, "ДатаКонца") ?? Date(header, "ДатаКонца");
        var warnings = new List<string>
        {
            "Выручка — поступления от контрагентов без собственных переводов, возвратов, кредитов и взносов; расходы — операционные списания без платежей по кредиту и выплат собственнику. Проверьте значения.",
        };

        var parsed = docs.Select(Map).ToList();
        var ownInn = MostCommon(parsed.Where(d => d.ReceiverAccount == ours).Select(d => d.ReceiverInn)
            .Concat(parsed.Where(d => d.PayerAccount == ours).Select(d => d.PayerInn)));

        decimal revenue = 0, expenses = 0, loan = 0, owner = 0, allCredits = 0;
        int revenueCount = 0, expenseCount = 0, loanCount = 0, excluded = 0, foreign = 0, outside = 0;
        var loanMonths = new HashSet<(int, int)>();
        foreach (var d in parsed)
        {
            var credit = d.ReceiverAccount == ours;
            var debit = d.PayerAccount == ours;
            if (credit == debit) { foreign++; continue; }
            if (d.Date is { } day && (from is { } f && day < f || to is { } t && day > t)) { outside++; continue; }
            var purpose = d.Purpose.ToLowerInvariant();
            var own = ownInn.Length > 0 && d.PayerInn == d.ReceiverInn;
            if (credit)
            {
                allCredits += d.Amount;
                if (own || CreditExclusions.Any(purpose.Contains)) { excluded++; continue; }
                revenue += d.Amount; revenueCount++;
            }
            else
            {
                if (own) { excluded++; continue; }
                if (LoanPayment.Any(purpose.Contains))
                {
                    loan += d.Amount; loanCount++;
                    if (d.Date is { } m) loanMonths.Add((m.Year, m.Month));
                }
                else if (OwnerWithdrawal.Any(purpose.Contains)) owner += d.Amount;
                else { expenses += d.Amount; expenseCount++; }
            }
        }
        if (foreign > 0) warnings.Add($"Документов, не относящихся к счёту {ours}: {foreign} — пропущены.");
        if (outside > 0) warnings.Add($"Документов вне периода выписки: {outside} — пропущены.");
        if (excluded > 0) warnings.Add($"Исключено из выручки и расходов как собственные переводы, возвраты, кредиты и взносы: {excluded}.");
        if (owner > 0) warnings.Add($"Выплаты собственнику ({Rub(owner)}) в расходы не включены.");
        if (summary is not null && Money(summary, "ВсегоПоступило") is { } declared && Math.Abs(declared - allCredits) > 1m)
            warnings.Add($"Сумма поступлений по документам ({Rub(allCredits)}) не совпадает с итогом секции расчётного счёта ({Rub(declared)}).");

        var full = from is { } a && to is { } b && a.AddYears(1).AddDays(-1) == b;
        long? revenueValue = null, expensesValue = null, paymentsValue = null;
        string? revenueEvidence = null, expensesEvidence = null, paymentsEvidence = null;
        if (!full)
        {
            warnings.Add(from is null || to is null
                ? "В файле не указан период выписки: выручка и расходы не рассчитаны."
                : $"Период {from:dd.MM.yyyy} — {to:dd.MM.yyyy} не равен 12 месяцам: выручка, расходы и платёж не рассчитаны, чтобы не экстраполировать неполный период.");
        }
        else
        {
            revenueValue = Round(revenue);
            revenueEvidence = $"Поступления от контрагентов: {revenueCount} документов на {Rub(revenue)} за {from:dd.MM.yyyy} — {to:dd.MM.yyyy}";
            expensesValue = Round(expenses);
            expensesEvidence = $"Операционные списания: {expenseCount} документов на {Rub(expenses)} (без платежей по кредиту и выплат собственнику)";
            if (loanCount == 0)
            {
                paymentsValue = 0;
                paymentsEvidence = "Платежей по кредиту по назначению платежа не найдено";
                warnings.Add("Платежи по кредитам определялись по назначению платежа («погашение кредита» и т. п.); если они оформлены иначе, укажите значение вручную.");
            }
            else
            {
                paymentsValue = Round(loan / 12m);
                paymentsEvidence = $"Платежи по кредиту: {loanCount} за {loanMonths.Count} мес. на {Rub(loan)}; среднее за 12 месяцев {Rub(loan / 12m)}";
                if (loanMonths.Count < 12) warnings.Add($"Платежи по кредиту найдены не во всех месяцах ({loanMonths.Count} из 12): проверьте ежемесячный платёж.");
            }
        }

        var validPeriod = from is not null && to is not null && from <= to;
        return new StatementExtraction(Source, ParserId, validPeriod ? from : null, validPeriod ? to : null,
            new()
            {
                ["revenue"] = new(revenueValue, revenueEvidence, null, null),
                ["expenses"] = new(expensesValue, expensesEvidence, null, null),
                ["payments"] = new(paymentsValue, paymentsEvidence, null, null),
            }, warnings);
    }

    private static string Decode(byte[] data)
    {
        if (data.Length >= 3 && data[0] == 0xEF && data[1] == 0xBB && data[2] == 0xBF) return Encoding.UTF8.GetString(data, 3, data.Length - 3);
        var windows = Encoding.GetEncoding(1251).GetString(data);
        // Имя кодировки в заголовке — ASCII («Windows», «DOS»), поэтому его видно при любом первичном чтении.
        var declared = windows.Split('\n').Take(25).Select(l => Split(l.Trim())).Where(p => p.Key.Length > 0 && p.Value.Length > 0 && p.Value.ToUpperInvariant() is "DOS" or "WINDOWS" or "UTF-8" or "UTF8")
            .Select(p => p.Value.ToUpperInvariant()).FirstOrDefault();
        return declared switch
        {
            "DOS" => Encoding.GetEncoding(866).GetString(data),
            "UTF-8" or "UTF8" => Encoding.UTF8.GetString(data),
            _ => windows,
        };
    }

    private static (string Key, string Value) Split(string line)
    {
        var i = line.IndexOf('=');
        return i < 0 ? (line, "") : (line[..i].Trim(), line[(i + 1)..].Trim());
    }

    private static Doc Map(Dictionary<string, string> d)
    {
        string Get(string key) => d.TryGetValue(key, out var v) ? v.Trim() : "";
        var date = Date(d, "ДатаСписано") ?? Date(d, "ДатаПоступило") ?? Date(d, "Дата");
        var amount = Money(d, "Сумма") ?? 0m;
        return new Doc(Get("Номер"), date, amount, Get("ПлательщикСчет"), Get("ПлательщикИНН"), Get("ПолучательСчет"), Get("ПолучательИНН"), Get("НазначениеПлатежа"));
    }

    private static DateOnly? Date(Dictionary<string, string>? d, string key) =>
        d is not null && d.TryGetValue(key, out var v) && DateOnly.TryParseExact(v.Trim(), "dd.MM.yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date : null;

    private static decimal? Money(Dictionary<string, string> d, string key) =>
        d.TryGetValue(key, out var v) && decimal.TryParse(v.Trim().Replace(" ", "").Replace(',', '.'), NumberStyles.Number, CultureInfo.InvariantCulture, out var m) && m >= 0
            ? m : null;

    private static string MostCommon(IEnumerable<string> values) =>
        values.Where(v => v.Length > 0).GroupBy(v => v).OrderByDescending(g => g.Count()).Select(g => g.Key).FirstOrDefault() ?? "";

    private static long Round(decimal value) => (long)Math.Round(value, MidpointRounding.AwayFromZero);

    private static string Rub(decimal value) =>
        Round(value).ToString("N0", CultureInfo.GetCultureInfo("ru-RU")).Replace(' ', ' ').Replace(' ', ' ') + " ₽";

    private static ApiException Unreadable(string message) =>
        new(422, "document_unreadable", message + " Заполните показатели вручную.");
}

/// <summary>
/// Файлы в формате «1CClientBankExchange» разбираются встроенным парсером (без ML) независимо от режима DocumentExtraction;
/// остальные документы передаются настроенному обработчику (HTTP или «отключено»).
/// </summary>
public sealed class FormatAwareStatementExtractor(IStatementExtractor inner) : IStatementExtractor
{
    public async Task<StatementExtraction> ExtractAsync(Stream file, string name, string mimeType, CancellationToken ct)
    {
        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();
        if (ClientBankStatementParser.LooksLike(bytes)) return ClientBankStatementParser.Parse(bytes);
        buffer.Position = 0;
        return await inner.ExtractAsync(buffer, name, mimeType, ct);
    }
}
