using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using CreditCabinet.Api.Common;
using CreditCabinet.Api.Integrations.Statements;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Integrations;

/// <summary>Парсер v2: формат → счета и операции → категории; показатели анкеты поверх операций.</summary>
public class StatementParserV2Tests
{
    static StatementParserV2Tests() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    private const string Main = "40702810100000000001";
    private const string Second = "40702810100000000002";
    private const string Inn = "7701234567";

    private static string Money(decimal v) => v.ToString("0.00", CultureInfo.InvariantCulture);

    /// <summary>Документ с полным набором полей реальной выгрузки.</summary>
    private static string Doc(string number, string date, decimal amount, string payerAccount, string payerInn, string payerName,
        string receiverAccount, string receiverInn, string receiverName, string purpose, bool accountOnlyInRasch = false)
    {
        var payer = accountOnlyInRasch ? $"ПлательщикСчет=\r\nПлательщикРасчСчет={payerAccount}\r\n" : $"ПлательщикСчет={payerAccount}\r\nПлательщикРасчСчет={payerAccount}\r\n";
        var receiver = accountOnlyInRasch ? $"ПолучательСчет=\r\nПолучательРасчСчет={receiverAccount}\r\n" : $"ПолучательСчет={receiverAccount}\r\nПолучательРасчСчет={receiverAccount}\r\n";
        return "СекцияДокумент=Платежное поручение\r\n"
            + $"Номер={number}\r\nДата={date}\r\nСумма={Money(amount)}\r\n"
            + $"Плательщик=ИНН {payerInn} {payerName}\r\nПлательщик1={payerName}\r\nПлательщикИНН={payerInn}\r\nПлательщикКПП=770101001\r\n{payer}"
            + "ПлательщикБанк1=АО «Вымышленный банк»\r\nПлательщикБИК=044525999\r\nПлательщикКорсчет=30101810400000000999\r\n"
            + $"Получатель=ИНН {receiverInn} {receiverName}\r\nПолучатель1={receiverName}\r\nПолучательИНН={receiverInn}\r\nПолучательКПП=770201001\r\n{receiver}"
            + "ПолучательБанк1=АО «Другой вымышленный банк»\r\nПолучательБИК=044525888\r\nПолучательКорсчет=30101810400000000888\r\n"
            + $"ВидОплаты=01\r\nОчередность=5\r\nДатаСписано={date}\r\nНазначениеПлатежа={purpose}\r\nКонецДокумента\r\n";
    }

    private static string Section(string account, string from, string to, decimal opening, decimal totalIn, decimal totalOut, decimal closing) =>
        $"СекцияРасчСчет\r\nДатаНачала={from}\r\nДатаКонца={to}\r\nРасчСчет={account}\r\nНачальныйОстаток={Money(opening)}\r\n"
        + $"ВсегоПоступило={Money(totalIn)}\r\nВсегоСписано={Money(totalOut)}\r\nКонечныйОстаток={Money(closing)}\r\nКонецРасчСчет\r\n";

    private static string Text(string sections, string documents, string from = "01.10.2025", string to = "30.09.2026", string encoding = "Windows", string accounts = $"РасчСчет={Main}\r\n") =>
        $"1CClientBankExchange\r\nВерсияФормата=1.03\r\nКодировка={encoding}\r\nОтправитель=Вымышленный банк\r\nПолучатель=Бухгалтерия\r\n"
        + $"ДатаСоздания=01.10.2026\r\nВремяСоздания=10:00:00\r\nДатаНачала={from}\r\nДатаКонца={to}\r\n{accounts}Документ=Платежное поручение\r\n"
        + sections + documents + "КонецФайла\r\n";

    private static byte[] Win(string text) => Encoding.GetEncoding(1251).GetBytes(text);

    private static string Income(string n, string date, decimal amount, string purpose = "Оплата по договору поставки хлеба") =>
        Doc(n, date, amount, "40702810900000000100", "7700000100", "ООО «Покупатель»", Main, Inn, "ООО «Пекарня Восход»", purpose);

    private static string Expense(string n, string date, decimal amount, string purpose, string account = Main) =>
        Doc(n, date, amount, account, Inn, "ООО «Пекарня Восход»", "40702810900000000500", "7700000500", "ООО «Контрагент»", purpose);

    [Fact]
    public void Bank_like_file_gives_accounts_operations_and_counterparties()
    {
        var file = Win(Text(Section(Main, "01.10.2025", "30.09.2026", 150_000m, 1_000_000m, 400_000m, 750_000m),
            Income("1", "05.10.2025", 1_000_000m) + Expense("2", "10.10.2025", 400_000m, "Оплата поставщику за муку по счёту 12, в т.ч. НДС 20% 66666-67")));
        var data = ClientBankStatementParser.Read(file);
        var account = Assert.Single(data.Accounts);
        Assert.Equal((150_000m, 1_000_000m, 400_000m, 750_000m), (account.OpeningBalance, account.TotalIn, account.TotalOut, account.ClosingBalance));
        Assert.Equal(750_000m, data.ClosingBalance);
        Assert.Equal(Inn, data.OwnInn);
        Assert.Equal(2, data.Operations.Count);
        var income = data.Operations[0];
        Assert.Equal(("income", "ООО «Покупатель»", "7700000100", StatementCategory.Revenue, new DateOnly(2025, 10, 5)),
            (income.Direction, income.CounterpartyName, income.CounterpartyInn, income.Category, income.Date));
        Assert.Equal("1|20251005|1000000.00", income.Id);
        // «в т.ч. НДС» в назначении — сведения о сумме, а не налоговый платёж.
        Assert.Equal(StatementCategory.Purchases, data.Operations[1].Category);
        Assert.Empty(data.Warnings);

        var extraction = ClientBankStatementParser.Parse(file);
        Assert.Equal(1_000_000, extraction.Fields["revenue"].Value);
        Assert.Equal(400_000, extraction.Fields["expenses"].Value);
        Assert.Equal(2, extraction.OperationsCount);
        Assert.Single(extraction.Accounts!);
    }

    [Fact]
    public void Two_accounts_count_together_and_transfers_between_them_are_excluded()
    {
        var file = Win(Text(
            Section(Main, "01.10.2025", "30.09.2026", 0m, 600_000m, 300_000m, 300_000m)
            + Section(Second, "01.10.2025", "30.09.2026", 0m, 700_000m, 100_000m, 600_000m),
            Income("1", "05.10.2025", 600_000m)
            + Doc("2", "06.10.2025", 300_000m, Main, Inn, "ООО «Пекарня Восход»", Second, Inn, "ООО «Пекарня Восход»", "Перевод собственных средств")
            + Doc("3", "07.10.2025", 400_000m, "40702810900000000100", "7700000100", "ООО «Покупатель»", Second, Inn, "ООО «Пекарня Восход»", "Оплата по счёту 5")
            + Expense("4", "08.10.2025", 100_000m, "Аренда помещения за октябрь", Second),
            accounts: $"РасчСчет={Main}\r\nРасчСчет={Second}\r\n"));
        var data = ClientBankStatementParser.Read(file);
        Assert.Equal(2, data.Accounts.Count);
        Assert.Equal(900_000m, data.ClosingBalance);
        Assert.Equal(StatementCategory.OwnTransfer, data.Operations.Single(o => o.Id.StartsWith("2|")).Category);
        Assert.Empty(data.Warnings); // итоги банка совпадают с документами по каждому счёту, включая входящий перевод
        var extraction = ClientBankStatementParser.Parse(file);
        Assert.Equal(1_000_000, extraction.Fields["revenue"].Value);
        Assert.Equal(100_000, extraction.Fields["expenses"].Value);
        Assert.Contains(extraction.Warnings, w => w.Contains("Счетов в выписке: 2"));
    }

    [Fact]
    public void Account_from_rasch_schet_is_used_when_schet_is_empty()
    {
        var file = Win(Text("", Doc("1", "05.10.2025", 500_000m, "40702810900000000100", "7700000100", "ООО «Покупатель»", Main, Inn, "ООО «Пекарня Восход»", "Оплата", accountOnlyInRasch: true)));
        var op = Assert.Single(ClientBankStatementParser.Read(file).Operations);
        Assert.Equal(("income", Main), (op.Direction, op.Account));
    }

    [Theory]
    [InlineData("30.09.2026", true)]   // ровно 12 месяцев
    [InlineData("03.10.2026", true)]   // +3 дня — выгрузка сдвинута на выходные
    [InlineData("25.09.2026", true)]   // −5 дней
    [InlineData("10.10.2026", false)]  // +10 дней — уже не 12 месяцев
    [InlineData("31.03.2026", false)]  // полгода: не экстраполируем
    public void Twelve_month_period_allows_five_days(string to, bool computed)
    {
        var result = ClientBankStatementParser.Parse(Win(Text("", Income("1", "05.10.2025", 1_000_000m), to: to)));
        Assert.Equal(computed, result.Fields["revenue"].Value is not null);
        if (!computed) Assert.Contains(result.Warnings, w => w.Contains("не равен 12 месяцам"));
    }

    [Theory]
    [InlineData("Windows")]
    [InlineData("DOS")]
    [InlineData("UTF-8 BOM")]
    [InlineData("UTF-8 без BOM")]
    public void Encodings_are_read_correctly(string variant)
    {
        var text = Text("", Income("1", "05.10.2025", 1_000_000m), encoding: variant == "DOS" ? "DOS" : variant == "Windows" ? "Windows" : "UTF-8");
        if (variant == "UTF-8 без BOM") text = text.Replace("Кодировка=UTF-8\r\n", "");
        var bytes = variant switch
        {
            "DOS" => Encoding.GetEncoding(866).GetBytes(text),
            "Windows" => Win(text),
            "UTF-8 BOM" => new UTF8Encoding(true).GetPreamble().Concat(Encoding.UTF8.GetBytes(text)).ToArray(),
            _ => Encoding.UTF8.GetBytes(text),
        };
        var op = Assert.Single(ClientBankStatementParser.Read(bytes).Operations);
        // В DOS-кодировке (866) нет кавычек «», поэтому сверяем само имя.
        Assert.Contains("Покупатель", op.CounterpartyName);
        Assert.Equal("Оплата по договору поставки хлеба", op.Purpose);
    }

    [Theory]
    [InlineData("income", "Оплата по договору поставки хлеба", StatementCategory.Revenue)]
    [InlineData("income", "Получение кредита по договору 15-К", StatementCategory.LoanIn)]
    [InlineData("income", "Возврат ошибочно перечисленных средств", StatementCategory.Refund)]
    [InlineData("income", "Взнос учредителя в имущество", StatementCategory.OwnTransfer)]
    [InlineData("expense", "Погашение кредита и процентов по кредитному договору 15-К", StatementCategory.LoanPayment)]
    [InlineData("expense", "Выплата дивидендов учредителю", StatementCategory.OwnerWithdrawal)]
    [InlineData("expense", "Возврат аванса покупателю", StatementCategory.Refund)]
    [InlineData("expense", "Единый налоговый платёж (ЕНП)", StatementCategory.Tax)]
    [InlineData("expense", "Страховые взносы за сентябрь", StatementCategory.Tax)]
    [InlineData("expense", "Заработная плата за сентябрь", StatementCategory.Salary)]
    [InlineData("expense", "НДФЛ за сентябрь", StatementCategory.Salary)]
    [InlineData("expense", "Аванс за первую половину месяца", StatementCategory.Salary)]
    [InlineData("expense", "Аренда помещения за октябрь, без НДС", StatementCategory.Rent)]
    [InlineData("expense", "Оплата поставщику за сырьё, в т.ч. НДС 10%", StatementCategory.Purchases)]
    [InlineData("expense", "Аванс поставщику за товар", StatementCategory.Purchases)]
    [InlineData("expense", "Оплата услуг связи", StatementCategory.OtherExpense)]
    public void Each_category_by_rules(string direction, string purpose, string category) =>
        Assert.Equal(category, StatementCategorizer.Categorize(direction, purpose, ownAccounts: false, ownInn: false));

    [Fact]
    public void Own_inn_on_both_sides_is_an_own_transfer_even_with_a_neutral_purpose() =>
        Assert.Equal(StatementCategory.OwnTransfer, StatementCategorizer.Categorize("income", "Оплата по счёту", ownAccounts: false, ownInn: true));

    [Theory]
    [InlineData("1CClientBankExchange\r\nРасчСчет=40702810100000000001\r\nКонецФайла\r\n", "нет платёжных документов")]
    [InlineData("1CClientBankExchange\r\nСекцияДокумент=Платежное поручение\r\nНомер=1\r\nКонецДокумента\r\nКонецФайла\r\n", "Не указан расчётный счёт")]
    [InlineData("Выписка по счёту\r\n", "не похож на выписку")]
    public void Broken_files_are_a_clear_422(string text, string message)
    {
        var e = Assert.Throws<ApiException>(() => ClientBankStatementParser.Read(Win(text)));
        Assert.Equal(422, e.Status);
        Assert.Contains(message, e.Message);
        Assert.Contains("Заполните показатели вручную", e.Message);
    }

    [Fact]
    public async Task Pasted_statement_text_is_saved_as_a_statement_file_and_parsed_the_same_way()
    {
        using var app = new TestApp();
        using var client = await app.ClientAsync();
        var text = Text(Section(Main, "01.10.2025", "30.09.2026", 0m, 1_000_000m, 400_000m, 600_000m),
            Income("1", "05.10.2025", 1_000_000m) + Expense("2", "10.10.2025", 400_000m, "Оплата поставщику за муку"), encoding: "Windows");
        var saved = await (await client.PostAsJsonAsync("/api/files/statement-text", new { text = "  \r\n" + text })).ReadAsync<JsonElement>();
        Assert.Equal("Выписка_1С.txt", saved.GetProperty("name").GetString());
        Assert.Equal("text/plain", saved.GetProperty("mimeType").GetString());
        var id = saved.GetProperty("id").GetString();
        var result = await (await client.PostAsync($"/api/files/{id}/extract-statement", null)).ReadAsync<JsonElement>();
        Assert.Equal(1_000_000, result.GetProperty("fields").GetProperty("revenue").GetProperty("value").GetInt64());
        Assert.Equal(2, result.GetProperty("operationsCount").GetInt32());
        // Номер счёта в ответе маскируется.
        Assert.Equal("…0001", result.GetProperty("accounts")[0].GetProperty("number").GetString());
        Assert.Equal(600_000m, result.GetProperty("accounts")[0].GetProperty("closingBalance").GetDecimal());

        var wrong = await client.PostAsJsonAsync("/api/files/statement-text", new { text = "Просто текст" });
        Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);
        using var analyst = await app.AnalystAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await analyst.PostAsJsonAsync("/api/files/statement-text", new { text })).StatusCode);
    }
}
