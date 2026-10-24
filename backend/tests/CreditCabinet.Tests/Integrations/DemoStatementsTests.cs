using System.Text.Json;
using CreditCabinet.Api.Integrations.Statements;

namespace CreditCabinet.Tests.Integrations;

/// <summary>Каждая синтетическая выписка demo-documents/statement-1c-*.txt разбирается в значения из expected-values.json.</summary>
public class DemoStatementsTests
{
    private static DirectoryInfo Demo()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "demo-documents"))) dir = dir.Parent;
        return new DirectoryInfo(Path.Combine(dir!.FullName, "demo-documents"));
    }

    public static TheoryData<string> Files()
    {
        var data = new TheoryData<string>();
        using var json = JsonDocument.Parse(File.ReadAllText(Path.Combine(Demo().FullName, "expected-values.json")));
        foreach (var file in json.RootElement.GetProperty("statements1c").EnumerateObject()) data.Add(file.Name);
        return data;
    }

    private static long? Number(JsonElement e) => e.ValueKind == JsonValueKind.Null ? null : e.GetInt64();

    [Theory]
    [MemberData(nameof(Files))]
    public void Demo_statement_matches_expected_values(string file)
    {
        using var json = JsonDocument.Parse(File.ReadAllText(Path.Combine(Demo().FullName, "expected-values.json")));
        var expected = json.RootElement.GetProperty("statements1c").GetProperty(file);
        var bytes = File.ReadAllBytes(Path.Combine(Demo().FullName, file));

        var result = ClientBankStatementParser.Parse(bytes);
        Assert.Equal(Number(expected.GetProperty("revenue")), result.Fields["revenue"].Value);
        Assert.Equal(Number(expected.GetProperty("expenses")), result.Fields["expenses"].Value);
        Assert.Equal(Number(expected.GetProperty("paymentsPerMonth")), result.Fields["payments"].Value);

        var data = ClientBankStatementParser.Read(bytes);
        Assert.Equal(expected.GetProperty("accounts").GetInt32(), data.Accounts.Count);
        Assert.Equal(expected.GetProperty("operations").GetInt32(), data.Operations.Count);
        Assert.Equal(expected.GetProperty("closingBalance").GetDecimal(), data.ClosingBalance);
        foreach (var category in expected.GetProperty("categories").EnumerateObject())
            Assert.Equal(category.Value.GetDecimal(), data.Operations.Where(o => o.Category == category.Name).Sum(o => o.Amount));
        // Итоги банка по счетам совпадают с документами — предупреждений о расхождении нет.
        Assert.DoesNotContain(data.Warnings, w => w.Contains("не совпадают"));
    }
}
