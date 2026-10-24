using System.Text.RegularExpressions;

namespace CreditCabinet.Api.Integrations.Statements;

/// <summary>
/// Категория операции по правилам: собственные счета и ИНН, затем ключевые слова назначения платежа.
/// Порядок важен: «НДФЛ» — это зарплатный платёж, а не общий налог; кредит и возврат проверяются раньше выручки.
/// </summary>
public static class StatementCategorizer
{
    private static readonly string[] OwnTransfer = ["между своими счетами", "перевод собственных", "перевод между счетами"];
    private static readonly string[] OwnerContribution = ["взнос", "пополнение", "собственных средств", "заём учредителя", "займ учредителя"];
    private static readonly string[] LoanIn = ["кредит", "займ", "заём", "транш"];
    private static readonly string[] Refund = ["возврат"];
    private static readonly string[] LoanPayment =
        ["погашение кредита", "погашение займа", "по кредитному договору", "процент по кредит", "проценты по кредит", "погашение основного долга", "проценты за пользование кредитом"];
    private static readonly string[] OwnerWithdrawal = ["собственнику", "учредителю", "дивиденд", "вывод средств"];
    private static readonly string[] Salary = ["заработн", "зарплат", "ндфл", "оплата труда"];
    private static readonly string[] Tax = ["енп", "единый налоговый", "фнс", "уфк", "налог", "страховые взносы", "ндс", "усн"];
    private static readonly string[] Rent = ["аренд"];
    private static readonly string[] Purchases = ["поставщик", "поставк", "товар", "сырь", "материал", "закупк", "комплектующ"];

    // «в т.ч. НДС 20% — 1 000,00», «без НДС», «НДС не облагается» — сведения о сумме, а не налоговый платёж.
    private static readonly Regex VatNote = new(@"(в\s*т\.?\s*ч\.?|включая|в\s+том\s+числе)\s*ндс[^;]*|без\s*(налога\s*)?\(?ндс\)?|ндс\s*не\s*облага\w*",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.Compiled);

    public static string Categorize(string direction, string purpose, bool ownAccounts, bool ownInn)
    {
        var text = VatNote.Replace(purpose.ToLowerInvariant(), " ");
        bool Has(string[] words) => words.Any(text.Contains);
        if (ownAccounts || ownInn || Has(OwnTransfer)) return StatementCategory.OwnTransfer;
        if (direction == "income")
        {
            if (Has(OwnerContribution)) return StatementCategory.OwnTransfer;
            if (Has(Refund)) return StatementCategory.Refund;
            if (Has(LoanIn)) return StatementCategory.LoanIn;
            return StatementCategory.Revenue;
        }
        if (Has(LoanPayment)) return StatementCategory.LoanPayment;
        if (Has(OwnerWithdrawal)) return StatementCategory.OwnerWithdrawal;
        if (Has(Refund)) return StatementCategory.Refund;
        if (Has(Salary)) return StatementCategory.Salary;
        if (Has(Tax)) return StatementCategory.Tax;
        if (Has(Rent)) return StatementCategory.Rent;
        if (Has(Purchases)) return StatementCategory.Purchases;
        // «Аванс» без поставщика и товара — выплата сотрудникам; «аванс поставщику» уже попал в закупки.
        if (text.Contains("аванс")) return StatementCategory.Salary;
        return StatementCategory.OtherExpense;
    }
}
