using CreditCabinet.Domain.Pricing;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Domain.Pricing;

public class LoanMathTests
{
    [Theory]
    [InlineData(0)]
    [InlineData(0.19)]
    public void Inverse_annuity_matches_the_original_amount(double rate)
    {
        var payment = LoanMath.Annuity(2_000_000, 24, rate);
        Assert.True(double.IsFinite(payment));
        Assert.Equal(2_000_000, LoanMath.PrincipalForPayment(payment, 24, rate), 6);
    }

    [Fact]
    public void Zero_rate_math_does_not_produce_nan()
    {
        Assert.Equal(100_000, LoanMath.Annuity(2_400_000, 24, 0));
        var candidate = LoanMath.SuggestCounterOffer(TestData.BakeryForm(), TestData.Equipment with { Rate = 0 }, 0.35);
        Assert.Equal(4_400_000, candidate.Amount);
        Assert.Equal(48, candidate.Term);
    }

    [Fact]
    public void Annuity_matches_handoff_example()
    {
        // docs/04: 4 500 000 ₽ / 36 мес. / 19% → ≈ 164 952 ₽
        Assert.Equal(164_952, Math.Round(LoanMath.Annuity(4_500_000, 36, 0.19)));
    }

    [Fact]
    public void Debt_load_for_bakery_is_47_percent()
    {
        var form = TestData.BakeryForm();
        var load = LoanMath.DebtLoad(LoanMath.RequestedPayment(form, TestData.Equipment), form);
        Assert.Equal(47, Math.Round(load!.Value * 100));
    }

    [Fact]
    public void Counter_offer_for_bakery_matches_handoff()
    {
        // docs/04: 3 700 000 ₽ на 48 мес.
        var (amount, term) = LoanMath.SuggestCounterOffer(TestData.BakeryForm(), TestData.Equipment, 0.35);
        Assert.Equal(3_700_000, amount);
        Assert.Equal(48, term);
    }

    [Fact]
    public void Counter_offer_without_free_cash_flow_falls_back_to_80_percent()
    {
        var form = TestData.BakeryForm();
        form = form with { Expenses = form.Revenue }; // нет чистого потока
        var (amount, _) = LoanMath.SuggestCounterOffer(form, TestData.Equipment, 0.35);
        Assert.Equal(3_600_000, amount);
    }

    [Fact]
    public void Debt_load_is_unknown_without_positive_cash_flow()
    {
        var form = TestData.BakeryForm();
        form = form with { Expenses = form.Revenue };
        Assert.Null(LoanMath.DebtLoad(100_000, form));
    }

    [Fact]
    public void Unknown_current_payments_are_not_zero()
    {
        var form = TestData.BakeryForm();
        form = form with { Payments = null };
        Assert.Null(LoanMath.DebtLoad(100_000, form));
        form = form with { Payments = 0 };
        Assert.NotNull(LoanMath.DebtLoad(100_000, form));
    }
}
