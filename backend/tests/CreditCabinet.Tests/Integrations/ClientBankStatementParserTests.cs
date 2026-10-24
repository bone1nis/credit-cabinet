using System.Net;
using System.Text;
using CreditCabinet.Api.Common;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Integrations.Statements;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Integrations;

public class ClientBankStatementParserTests
{
    static ClientBankStatementParserTests() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    private static byte[] DemoFile()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "demo-documents"))) dir = dir.Parent;
        return File.ReadAllBytes(Path.Combine(dir!.FullName, "demo-documents", "Выписка_1С_Пекарня_Восход.txt"));
    }

    private const string Ours = "40702810000000000001";

    private static string Doc(string number, string date, decimal amount, string payerAccount, string payerInn, string receiverAccount, string receiverInn, string purpose) =>
        $"СекцияДокумент=Платежное поручение\r\nНомер={number}\r\nДата={date}\r\nСумма={amount.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture)}\r\n"
        + $"ПлательщикСчет={payerAccount}\r\nПлательщикИНН={payerInn}\r\nПолучательСчет={receiverAccount}\r\nПолучательИНН={receiverInn}\r\nНазначениеПлатежа={purpose}\r\nКонецДокумента\r\n";

    private static byte[] File1C(string documents, string from = "01.10.2025", string to = "30.09.2026", string account = Ours, string encoding = "Windows") =>
        Encoding.GetEncoding(encoding == "DOS" ? 866 : 1251).GetBytes(
            $"1CClientBankExchange\r\nВерсияФормата=1.02\r\nКодировка={encoding}\r\nДатаНачала={from}\r\nДатаКонца={to}\r\nРасчСчет={account}\r\n{documents}КонецФайла\r\n");

    [Fact]
    public void Demo_statement_is_read_from_its_actual_content_with_sources()
    {
        var result = ClientBankStatementParser.Parse(DemoFile());
        Assert.Equal("parser", result.Source);
        Assert.Equal(new DateOnly(2025, 10, 1), result.PeriodFrom);
        Assert.Equal(new DateOnly(2026, 9, 30), result.PeriodTo);
        Assert.Equal(18_000_000, result.Fields["revenue"].Value);
        Assert.Equal(12_600_000, result.Fields["expenses"].Value); // без платежей по кредиту и выплат собственнику
        Assert.Equal(45_000, result.Fields["payments"].Value);
        Assert.All(result.Fields.Values, f => Assert.False(string.IsNullOrWhiteSpace(f.Evidence)));
        Assert.Contains(result.Warnings, w => w.Contains("собственнику"));
    }

    [Fact]
    public void Values_follow_the_content_not_the_file_name()
    {
        var bytes = File1C(
            Doc("1", "05.10.2025", 1_000_000m, "40702810000000000100", "7700000100", Ours, "7701234567", "Оплата по договору")
            + Doc("2", "10.10.2025", 400_000m, Ours, "7701234567", "40702810000000000500", "7700000500", "Закупка сырья"),
            from: "01.10.2025", to: "30.09.2026");
        var result = ClientBankStatementParser.Parse(bytes);
        Assert.Equal(1_000_000, result.Fields["revenue"].Value);
        Assert.Equal(400_000, result.Fields["expenses"].Value);
        Assert.Equal(0, result.Fields["payments"].Value); // платежей по кредиту в файле нет
    }

    [Fact]
    public void Incomplete_period_is_not_extrapolated()
    {
        var bytes = File1C(Doc("1", "05.10.2025", 1_000_000m, "40702810000000000100", "7700000100", Ours, "7701234567", "Оплата"),
            from: "01.10.2025", to: "31.03.2026");
        var result = ClientBankStatementParser.Parse(bytes);
        Assert.Null(result.Fields["revenue"].Value);
        Assert.Null(result.Fields["expenses"].Value);
        Assert.Null(result.Fields["payments"].Value);
        Assert.Equal(new DateOnly(2026, 3, 31), result.PeriodTo);
        Assert.Contains(result.Warnings, w => w.Contains("не равен 12 месяцам"));
    }

    [Fact]
    public void Own_transfers_loans_returns_and_owner_money_do_not_become_revenue_or_expenses()
    {
        var bytes = File1C(
            Doc("1", "05.10.2025", 500_000m, "40702810000000000100", "7700000100", Ours, "7701234567", "Оплата по договору")
            + Doc("2", "06.10.2025", 300_000m, "40702810000000000999", "7701234567", Ours, "7701234567", "Перевод между своими счетами")
            + Doc("3", "07.10.2025", 200_000m, "40702810000000000700", "7700000700", Ours, "7701234567", "Получение кредита по договору")
            + Doc("4", "08.10.2025", 100_000m, "40702810000000000100", "7700000100", Ours, "7701234567", "Возврат ошибочного платежа")
            + Doc("5", "09.10.2025", 50_000m, Ours, "7701234567", "40817810000000000800", "7700000800", "Выплата собственнику")
            + Doc("6", "11.10.2025", 70_000m, Ours, "7701234567", "40702810000000000500", "7700000500", "Аренда"));
        var result = ClientBankStatementParser.Parse(bytes);
        Assert.Equal(500_000, result.Fields["revenue"].Value);
        Assert.Equal(70_000, result.Fields["expenses"].Value);
        Assert.Contains(result.Warnings, w => w.Contains("Исключено") && w.Contains("3"));
    }

    [Fact]
    public void Dos_encoding_is_read_correctly()
    {
        var bytes = File1C(Doc("1", "05.10.2025", 1_000_000m, "40702810000000000100", "7700000100", Ours, "7701234567", "Оплата за товар"), encoding: "DOS");
        Assert.Equal(1_000_000, ClientBankStatementParser.Parse(bytes).Fields["revenue"].Value);
    }

    [Theory]
    [InlineData("%PDF-1.4 not a statement")]
    [InlineData("1CClientBankExchange\r\nВерсияФормата=1.02\r\nКонецФайла\r\n")]
    public void Unsupported_or_empty_files_give_a_clear_error_instead_of_numbers(string text)
    {
        var data = Encoding.GetEncoding(1251).GetBytes(text);
        var error = Assert.Throws<ApiException>(() => ClientBankStatementParser.Parse(data));
        Assert.Equal(422, error.Status);
        Assert.Contains("вручную", error.Message);
    }

    [Fact]
    public async Task Uploaded_statement_is_parsed_through_the_api_without_ml_and_arbitrary_text_is_rejected()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        using var good = new MultipartFormDataContent { { new ByteArrayContent(DemoFile()), "file", "statement-1c.txt" } };
        var file = await (await client.PostAsync("/api/files", good)).ReadAsync<AttachmentDto>();
        Assert.Equal("text/plain", file.MimeType);
        var result = await (await client.PostAsync($"/api/files/{file.Id}/extract-statement", null)).ReadAsync<StatementExtraction>();
        Assert.Equal("parser", result.Source);
        Assert.Equal(18_000_000, result.Fields["revenue"].Value);

        using var random = new MultipartFormDataContent { { new ByteArrayContent(Encoding.UTF8.GetBytes("просто текст")), "file", "notes.txt" } };
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, (await client.PostAsync("/api/files", random)).StatusCode);

        // PDF по-прежнему требует настроенного обработчика (по умолчанию отключён) — значения не выдумываются
        using var pdf = new MultipartFormDataContent { { new ByteArrayContent(Encoding.ASCII.GetBytes("%PDF-1.4 x")), "file", "Выписка_по_счёту.pdf" } };
        var pdfFile = await (await client.PostAsync("/api/files", pdf)).ReadAsync<AttachmentDto>();
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await client.PostAsync($"/api/files/{pdfFile.Id}/extract-statement", null)).StatusCode);
    }
}
