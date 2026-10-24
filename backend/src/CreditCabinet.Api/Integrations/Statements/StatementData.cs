namespace CreditCabinet.Api.Integrations.Statements;

/// <summary>Расчётный счёт клиента из секции «СекцияРасчСчет»: период и итоги, как их указал банк.</summary>
public sealed record StatementAccount(
    string Number, DateOnly? From, DateOnly? To,
    decimal? OpeningBalance, decimal? TotalIn, decimal? TotalOut, decimal? ClosingBalance);

/// <summary>
/// Операция выписки относительно счёта клиента. Id стабилен для одного файла (номер, дата, сумма), поэтому
/// повторный разбор того же файла даёт те же операции. Операции не сохраняются в БД — файл разбирается по запросу.
/// </summary>
public sealed record StatementOperation(
    string Id, DateOnly Date, string Direction, decimal Amount,
    string CounterpartyName, string CounterpartyInn, string Purpose, string Account, string Category);

/// <summary>Результат разбора формата 1CClientBankExchange: счета клиента, период и нормализованные операции.</summary>
public sealed record StatementData(
    IReadOnlyList<StatementAccount> Accounts, IReadOnlyList<StatementOperation> Operations,
    DateOnly? From, DateOnly? To, string OwnInn, IReadOnlyList<string> Warnings)
{
    /// <summary>Период покрывает 12 календарных месяцев с допуском ±5 дней (выгрузки часто сдвинуты на выходные).</summary>
    public bool CoversYear => From is { } from && To is { } to
        && Math.Abs(to.DayNumber - from.AddYears(1).AddDays(-1).DayNumber) <= 5;

    /// <summary>Остаток на конец периода по всем счетам клиента; null, если банк не указал его хотя бы для одного счёта.</summary>
    public decimal? ClosingBalance => Accounts.Count > 0 && Accounts.All(a => a.ClosingBalance is not null)
        ? Accounts.Sum(a => a.ClosingBalance!.Value) : null;
}

/// <summary>Категории операций. Неоперационные (переводы между своими счетами, кредиты, деньги собственника, возвраты) не входят в выручку и расходы.</summary>
public static class StatementCategory
{
    public const string OwnTransfer = "own_transfer";
    public const string LoanIn = "loan_in";
    public const string LoanPayment = "loan_payment";
    public const string OwnerWithdrawal = "owner_withdrawal";
    public const string Refund = "refund";
    public const string Tax = "tax";
    public const string Salary = "salary";
    public const string Rent = "rent";
    public const string Purchases = "purchases";
    public const string Revenue = "revenue";
    public const string OtherExpense = "other_expense";

    /// <summary>Операционные расходы: входят в «Расходы за 12 месяцев» и в стресс-тест.</summary>
    public static readonly string[] OperatingExpenses = [Tax, Salary, Rent, Purchases, OtherExpense];

    public static bool IsOperating(string category) => category == Revenue || OperatingExpenses.Contains(category);
}
