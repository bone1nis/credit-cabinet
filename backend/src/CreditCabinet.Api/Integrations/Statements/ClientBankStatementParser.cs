using System.Globalization;
using System.Text;
using CreditCabinet.Api.Common;

namespace CreditCabinet.Api.Integrations.Statements;

/// <summary>
/// Детерминированный разбор выписки в текстовом формате обмена «1CClientBankExchange» (клиент-банк, версии 1.01–1.03).
/// Два слоя: <see cref="Read"/> — формат → счета и операции с категориями; <see cref="Parse"/> — показатели анкеты поверх операций.
/// Модель и OCR не используются, поэтому источник результата — <c>parser</c>. Содержимое операций не логируется.
/// </summary>
public static class ClientBankStatementParser
{
    public const string Header = "1CClientBankExchange";
    public const string Source = "parser";
    public const string ParserId = "1cclientbankexchange-rules-v2";

    static ClientBankStatementParser() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    /// <summary>Файл начинается с признака формата (после необязательной метки BOM).</summary>
    public static bool LooksLike(ReadOnlySpan<byte> data)
    {
        if (data.Length >= 3 && data[0] == 0xEF && data[1] == 0xBB && data[2] == 0xBF) data = data[3..];
        var header = Encoding.ASCII.GetBytes(Header);
        return data.Length >= header.Length && data[..header.Length].SequenceEqual(header);
    }

    /// <summary>Слой формата: счета клиента, период и операции относительно его счетов. Битый файл — 422 с понятным текстом.</summary>
    public static StatementData Read(byte[] data)
    {
        if (!LooksLike(data)) throw Unreadable("Файл не похож на выписку в формате 1CClientBankExchange.");
        var text = Decode(data);
        var header = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var headerAccounts = new List<string>();
        var sections = new List<Dictionary<string, string>>();
        var docs = new List<Dictionary<string, string>>();
        Dictionary<string, string>? section = null;
        string? current = null;
        foreach (var raw in text.Split('\n'))
        {
            var line = raw.Trim('\r', ' ', '\t', '﻿');
            if (line.Length == 0) continue;
            var (key, value) = Split(line);
            if (Is(key, "КонецФайла")) break;
            if (Is(key, "СекцияРасчСчет")) { section = new(StringComparer.OrdinalIgnoreCase); current = "account"; continue; }
            if (Is(key, "КонецРасчСчет")) { if (section is not null) sections.Add(section); section = null; current = null; continue; }
            if (Is(key, "СекцияДокумент")) { section = new(StringComparer.OrdinalIgnoreCase); current = "doc"; continue; }
            if (Is(key, "КонецДокумента")) { if (section is not null) docs.Add(section); section = null; current = null; continue; }
            if (current is not null && section is not null) section[key] = value;
            else if (current is null)
            {
                if (Is(key, "РасчСчет") && value.Length > 0) headerAccounts.Add(value);
                header[key] = value;
            }
        }
        if (docs.Count == 0) throw Unreadable("В файле нет платёжных документов (секций СекцияДокумент).");

        var accounts = sections
            .Where(s => Get(s, "РасчСчет").Length > 0)
            .Select(s => new StatementAccount(Get(s, "РасчСчет"), Date(s, "ДатаНачала"), Date(s, "ДатаКонца"),
                Money(s, "НачальныйОстаток", signed: true), Money(s, "ВсегоПоступило"), Money(s, "ВсегоСписано"), Money(s, "КонечныйОстаток", signed: true)))
            .ToList();
        // Счета без секции остатков (только «РасчСчет=» в заголовке) тоже счета клиента, но без итогов банка.
        foreach (var number in headerAccounts.Where(n => accounts.All(a => a.Number != n)))
            accounts.Add(new StatementAccount(number, Date(header, "ДатаНачала"), Date(header, "ДатаКонца"), null, null, null, null));
        if (accounts.Count == 0) throw Unreadable("Не указан расчётный счёт (РасчСчет): неизвестно, какие операции входящие и исходящие.");
        var ours = accounts.Select(a => a.Number).ToHashSet();

        var from = Min(accounts.Select(a => a.From).Append(Date(header, "ДатаНачала")));
        var to = Max(accounts.Select(a => a.To).Append(Date(header, "ДатаКонца")));
        if (from is { } f0 && to is { } t0 && f0 > t0) { from = null; to = null; }

        var parsed = docs.Select(Map).ToList();
        var ownInn = MostCommon(parsed.Where(d => ours.Contains(d.ReceiverAccount)).Select(d => d.ReceiverInn)
            .Concat(parsed.Where(d => ours.Contains(d.PayerAccount)).Select(d => d.PayerInn)));

        var warnings = new List<string>();
        var operations = new List<StatementOperation>();
        var seen = new HashSet<string>();
        var credited = new Dictionary<string, decimal>();
        int foreign = 0, outside = 0, undated = 0, duplicates = 0;
        foreach (var d in parsed)
        {
            var credit = ours.Contains(d.ReceiverAccount);
            var debit = ours.Contains(d.PayerAccount);
            if (!credit && !debit) { foreign++; continue; }
            if (d.Date is not { } day) { undated++; continue; }
            if (from is { } f && day < f || to is { } t && day > t) { outside++; continue; }
            var id = $"{d.Number}|{day:yyyyMMdd}|{d.Amount.ToString("0.00", CultureInfo.InvariantCulture)}";
            if (!seen.Add(id)) { duplicates++; continue; }
            if (credit) credited[d.ReceiverAccount] = credited.GetValueOrDefault(d.ReceiverAccount) + d.Amount;
            // Перевод между своими счетами — расход одного счёта клиента; в выручку и расходы он не входит.
            var direction = credit && !debit ? "income" : "expense";
            var ownInnMatch = ownInn.Length > 0 && d.PayerInn == ownInn && d.ReceiverInn == ownInn;
            var category = StatementCategorizer.Categorize(direction, d.Purpose, credit && debit, ownInnMatch);
            operations.Add(new StatementOperation(id, day, direction, d.Amount,
                direction == "income" ? d.PayerName : d.ReceiverName,
                direction == "income" ? d.PayerInn : d.ReceiverInn,
                d.Purpose, direction == "income" ? d.ReceiverAccount : d.PayerAccount, category));
        }
        if (foreign > 0) warnings.Add($"Документов, не относящихся к счетам клиента: {foreign} — пропущены.");
        if (outside > 0) warnings.Add($"Документов вне периода выписки: {outside} — пропущены.");
        if (undated > 0) warnings.Add($"Документов без даты: {undated} — пропущены.");
        if (duplicates > 0) warnings.Add($"Повторяющихся документов: {duplicates} — учтены один раз.");
        foreach (var account in accounts.Where(a => a.TotalIn is not null))
        {
            var credits = credited.GetValueOrDefault(account.Number);
            if (Math.Abs(account.TotalIn!.Value - credits) > 1m)
                warnings.Add($"Поступления по документам счёта {Mask(account.Number)} ({Rub(credits)}) не совпадают с итогом банка ({Rub(account.TotalIn.Value)}).");
        }
        return new StatementData(accounts, operations, from, to, ownInn, warnings);
    }

    /// <summary>Показатели анкеты по операциям: выручка, операционные расходы и средний платёж по кредитам за 12 месяцев.</summary>
    public static StatementExtraction Parse(byte[] data)
    {
        var statement = Read(data);
        var ops = statement.Operations;
        var warnings = new List<string>
        {
            "Выручка — поступления от контрагентов без собственных переводов, возвратов, кредитов и взносов; расходы — операционные списания без платежей по кредиту и выплат собственнику. Проверьте значения.",
        };
        warnings.AddRange(statement.Warnings);

        decimal Sum(string category) => ops.Where(o => o.Category == category).Sum(o => o.Amount);
        int Count(string category) => ops.Count(o => o.Category == category);
        var revenue = Sum(StatementCategory.Revenue);
        var expenseOps = ops.Where(o => StatementCategory.OperatingExpenses.Contains(o.Category)).ToList();
        var expenses = expenseOps.Sum(o => o.Amount);
        var loanOps = ops.Where(o => o.Category == StatementCategory.LoanPayment).ToList();
        var loan = loanOps.Sum(o => o.Amount);
        var owner = Sum(StatementCategory.OwnerWithdrawal);
        var excluded = Count(StatementCategory.OwnTransfer) + Count(StatementCategory.Refund) + Count(StatementCategory.LoanIn);
        if (excluded > 0) warnings.Add($"Исключено из выручки и расходов как собственные переводы, возвраты, кредиты и взносы: {excluded}.");
        if (owner > 0) warnings.Add($"Выплаты собственнику ({Rub(owner)}) в расходы не включены.");
        if (statement.Accounts.Count > 1) warnings.Add($"Счетов в выписке: {statement.Accounts.Count}; выручка и расходы — по всем, переводы между ними исключены.");

        var from = statement.From;
        var to = statement.To;
        long? revenueValue = null, expensesValue = null, paymentsValue = null;
        string? revenueEvidence = null, expensesEvidence = null, paymentsEvidence = null;
        if (!statement.CoversYear)
        {
            warnings.Add(from is null || to is null
                ? "В файле не указан период выписки: выручка и расходы не рассчитаны."
                : $"Период {from:dd.MM.yyyy} — {to:dd.MM.yyyy} не равен 12 месяцам: выручка, расходы и платёж не рассчитаны, чтобы не экстраполировать неполный период.");
        }
        else
        {
            revenueValue = Round(revenue);
            revenueEvidence = $"Поступления от контрагентов: {Count(StatementCategory.Revenue)} документов на {Rub(revenue)} за {from:dd.MM.yyyy} — {to:dd.MM.yyyy}";
            expensesValue = Round(expenses);
            expensesEvidence = $"Операционные списания: {expenseOps.Count} документов на {Rub(expenses)} (без платежей по кредиту и выплат собственнику)";
            var loanMonths = loanOps.Select(o => (o.Date.Year, o.Date.Month)).Distinct().Count();
            if (loanOps.Count == 0)
            {
                paymentsValue = 0;
                paymentsEvidence = "Платежей по кредиту по назначению платежа не найдено";
                warnings.Add("Платежи по кредитам определялись по назначению платежа («погашение кредита» и т. п.); если они оформлены иначе, укажите значение вручную.");
            }
            else
            {
                paymentsValue = Round(loan / 12m);
                paymentsEvidence = $"Платежи по кредиту: {loanOps.Count} за {loanMonths} мес. на {Rub(loan)}; среднее за 12 месяцев {Rub(loan / 12m)}";
                if (loanMonths < 12) warnings.Add($"Платежи по кредиту найдены не во всех месяцах ({loanMonths} из 12): проверьте ежемесячный платёж.");
            }
        }

        return new StatementExtraction(Source, ParserId, from, to,
            new()
            {
                ["revenue"] = new(revenueValue, revenueEvidence, null, null),
                ["expenses"] = new(expensesValue, expensesEvidence, null, null),
                ["payments"] = new(paymentsValue, paymentsEvidence, null, null),
            }, warnings, statement.Accounts, ops.Count);
    }

    private sealed record Doc(string Number, DateOnly? Date, decimal Amount, string PayerAccount, string PayerInn, string PayerName,
        string ReceiverAccount, string ReceiverInn, string ReceiverName, string Purpose);

    private static string Decode(byte[] data)
    {
        if (data.Length >= 3 && data[0] == 0xEF && data[1] == 0xBB && data[2] == 0xBF) return Encoding.UTF8.GetString(data, 3, data.Length - 3);
        var windows = Encoding.GetEncoding(1251).GetString(data);
        // Имя кодировки в заголовке — ASCII («Windows», «DOS»), поэтому его видно при любом первичном чтении.
        var declared = windows.Split('\n').Take(25).Select(l => Split(l.Trim())).Where(p => Is(p.Key, "Кодировка") || p.Value.ToUpperInvariant() is "DOS" or "WINDOWS" or "UTF-8" or "UTF8")
            .Select(p => p.Value.ToUpperInvariant()).FirstOrDefault(v => v is "DOS" or "WINDOWS" or "UTF-8" or "UTF8");
        if (declared is "DOS") return Encoding.GetEncoding(866).GetString(data);
        if (declared is "UTF-8" or "UTF8") return Encoding.UTF8.GetString(data);
        // Без объявленной кодировки: корректный UTF-8 (в том числе вставленный текст без BOM) читаем как UTF-8.
        if (declared is null && IsUtf8(data)) return Encoding.UTF8.GetString(data);
        return windows;
    }

    private static bool IsUtf8(byte[] data)
    {
        try { new UTF8Encoding(false, true).GetString(data); return data.Any(b => b >= 0x80); }
        catch (DecoderFallbackException) { return false; }
    }

    private static (string Key, string Value) Split(string line)
    {
        var i = line.IndexOf('=');
        return i < 0 ? (line, "") : (line[..i].Trim(), line[(i + 1)..].Trim());
    }

    private static bool Is(string key, string name) => key.Equals(name, StringComparison.OrdinalIgnoreCase);

    private static string Get(Dictionary<string, string> d, string key) => d.TryGetValue(key, out var v) ? v.Trim() : "";

    // «ПлательщикСчет» бывает пустым у выгрузок, где счёт указан только в «ПлательщикРасчСчет».
    private static string Account(Dictionary<string, string> d, string side) =>
        Get(d, side + "Счет") is { Length: > 0 } account ? account : Get(d, side + "РасчСчет");

    private static string Name(Dictionary<string, string> d, string side) =>
        Get(d, side + "1") is { Length: > 0 } name ? name : Get(d, side);

    private static Doc Map(Dictionary<string, string> d) => new(
        Get(d, "Номер"), Date(d, "ДатаСписано") ?? Date(d, "ДатаПоступило") ?? Date(d, "Дата"), Money(d, "Сумма") ?? 0m,
        Account(d, "Плательщик"), Get(d, "ПлательщикИНН"), Name(d, "Плательщик"),
        Account(d, "Получатель"), Get(d, "ПолучательИНН"), Name(d, "Получатель"), Get(d, "НазначениеПлатежа"));

    private static DateOnly? Date(Dictionary<string, string>? d, string key) =>
        d is not null && d.TryGetValue(key, out var v) && DateOnly.TryParseExact(v.Trim(), "dd.MM.yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date : null;

    private static decimal? Money(Dictionary<string, string> d, string key, bool signed = false) =>
        d.TryGetValue(key, out var v) && decimal.TryParse(v.Trim().Replace(" ", "").Replace(' '.ToString(), "").Replace(',', '.'), NumberStyles.Number, CultureInfo.InvariantCulture, out var m)
        && (signed || m >= 0) ? m : null;

    private static DateOnly? Min(IEnumerable<DateOnly?> dates) => dates.Where(d => d is not null).DefaultIfEmpty(null).Min();
    private static DateOnly? Max(IEnumerable<DateOnly?> dates) => dates.Where(d => d is not null).DefaultIfEmpty(null).Max();

    private static string MostCommon(IEnumerable<string> values) =>
        values.Where(v => v.Length > 0).GroupBy(v => v).OrderByDescending(g => g.Count()).Select(g => g.Key).FirstOrDefault() ?? "";

    /// <summary>В предупреждениях — только последние цифры счёта.</summary>
    private static string Mask(string account) => account.Length > 4 ? "…" + account[^4..] : account;

    private static long Round(decimal value) => (long)Math.Round(value, MidpointRounding.AwayFromZero);

    private static string Rub(decimal value) =>
        Round(value).ToString("N0", CultureInfo.GetCultureInfo("ru-RU")).Replace(' ', ' ').Replace(' ', ' ') + " ₽";

    private static ApiException Unreadable(string message) =>
        new(422, "document_unreadable", message + " Заполните показатели вручную.");
}
