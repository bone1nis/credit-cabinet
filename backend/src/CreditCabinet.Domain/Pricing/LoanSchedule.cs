namespace CreditCabinet.Domain.Pricing;

/// <summary>Аннуитетный график. Деньги — decimal, округление до копеек «от нуля»; последний платёж закрывает остаток.</summary>
public sealed record LoanSchedule(
    decimal RegularPayment, decimal LastPayment, decimal TotalRepayment, decimal InterestTotal, IReadOnlyList<ScheduleRow> Rows)
{
    public static LoanSchedule Build(long amount, int termMonths, double annualRate)
    {
        if (amount <= 0 || termMonths <= 0) throw new ArgumentOutOfRangeException(nameof(amount), "Сумма и срок должны быть положительными.");
        static decimal Money(decimal value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);
        var monthly = (decimal)annualRate / 12m;
        var regular = monthly == 0m
            ? Money((decimal)amount / termMonths)
            : Money((decimal)amount * monthly / (1m - (decimal)Math.Pow(1 + (double)monthly, -termMonths)));
        var rows = new List<ScheduleRow>(termMonths);
        var balance = (decimal)amount;
        for (var n = 1; n <= termMonths; n++)
        {
            var interest = Money(balance * monthly);
            var last = n == termMonths;
            var principal = last ? balance : Math.Min(balance, regular - interest);
            var payment = principal + interest;
            balance -= principal;
            rows.Add(new ScheduleRow(n, payment, principal, interest, balance));
        }
        var total = rows.Sum(r => r.Payment);
        return new LoanSchedule(regular, rows[^1].Payment, total, total - amount, rows);
    }
}
