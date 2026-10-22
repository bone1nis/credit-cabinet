namespace CreditCabinet.Domain.Risk;

public sealed record CreditHistoryRecord
{
    public string Inn { get; init; } = "";
    public int ActiveLoans { get; init; }
    public long TotalDebt { get; init; }
    public long MonthlyPayments { get; init; }
    public int MaxOverdueDays12m { get; init; }
    public int CurrentOverdueDays { get; init; }
}
