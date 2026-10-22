using CreditCabinet.Domain.Pricing;

namespace CreditCabinet.Tests.Domain.Pricing;

public class LoanScheduleTests
{
    [Theory]
    [InlineData(3_600_000, 48, 0.21)]
    [InlineData(1_000_000, 12, 0.24)]
    [InlineData(1_300_000, 24, 0.24)]
    [InlineData(333_333, 7, 0.19)]
    [InlineData(500_000, 36, 0.0)]
    public void Schedule_closes_to_zero_and_principal_equals_the_amount(long amount, int term, double rate)
    {
        var s = LoanSchedule.Build(amount, term, rate);
        Assert.Equal(term, s.Rows.Count);
        Assert.Equal(0m, s.Rows[^1].Balance);
        Assert.Equal(amount, s.Rows.Sum(r => r.Principal));
        Assert.Equal(s.TotalRepayment, s.Rows.Sum(r => r.Payment));
        Assert.Equal(s.TotalRepayment - amount, s.InterestTotal);
        Assert.All(s.Rows, r => Assert.Equal(r.Payment, r.Principal + r.Interest));
        Assert.All(s.Rows, r => Assert.Equal(Math.Round(r.Payment, 2), r.Payment)); // копейки
    }

    [Fact]
    public void Regular_payments_are_equal_and_only_the_last_one_differs_by_rounding()
    {
        var s = LoanSchedule.Build(1_000_000, 12, 0.24);
        Assert.Equal(94_559.60m, s.RegularPayment); // 1 000 000 ₽, 2% в месяц, 12 мес. — эталонное значение аннуитета
        Assert.All(s.Rows.Take(11), r => Assert.Equal(s.RegularPayment, r.Payment));
        Assert.True(Math.Abs(s.LastPayment - s.RegularPayment) < 1m);
    }

    [Fact]
    public void Total_cost_is_the_sum_of_actual_payments_not_payment_times_term()
    {
        var s = LoanSchedule.Build(1_300_000, 24, 0.24);
        Assert.Equal(s.Rows.Sum(r => r.Payment), s.TotalRepayment);
        Assert.True(s.TotalRepayment > 1_300_000);
    }

    [Fact]
    public void Zero_rate_has_no_interest()
    {
        var s = LoanSchedule.Build(120_000, 12, 0);
        Assert.Equal(0m, s.InterestTotal);
        Assert.Equal(10_000m, s.RegularPayment);
    }

    [Theory]
    [InlineData(0, 12)]
    [InlineData(100_000, 0)]
    public void Invalid_input_is_rejected(long amount, int term) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => LoanSchedule.Build(amount, term, 0.2));
}
