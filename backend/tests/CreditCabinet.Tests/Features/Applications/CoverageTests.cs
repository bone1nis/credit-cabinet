using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Domain.Applications;

namespace CreditCabinet.Tests.Features.Applications;

public class CoverageTests
{
    [Fact]
    public void Unknown_purchase_cost_or_own_funds_is_not_treated_as_zero()
    {
        var none = NavigatorEvaluation.Coverage(new ApplicationForm(), 3_000_000);
        Assert.False(none.Known);
        Assert.Null(none.Uncovered);
        Assert.Contains("стоимость", none.Reason);

        var noFunds = NavigatorEvaluation.Coverage(new ApplicationForm { PurchaseCost = 5_000_000 }, 3_000_000);
        Assert.False(noFunds.Known);
        Assert.Null(noFunds.Available);
        Assert.Contains("собственные", noFunds.Reason);
    }

    [Theory]
    [InlineData(5_000_000, 500_000, 3_000_000, 3_500_000, 1_500_000)]
    [InlineData(4_000_000, 1_000_000, 3_000_000, 4_000_000, 0)]
    [InlineData(3_000_000, 2_000_000, 3_000_000, 5_000_000, 0)] // избыток не уходит в минус
    [InlineData(5_000_000, 0, 3_000_000, 3_000_000, 2_000_000)] // явный ноль — известное значение
    public void Uncovered_part_is_purchase_cost_minus_loan_and_own_funds(long cost, long own, long amount, long available, long uncovered)
    {
        var c = NavigatorEvaluation.Coverage(new ApplicationForm { PurchaseCost = cost, OwnFunds = own }, amount);
        Assert.True(c.Known);
        Assert.Equal(available, c.Available);
        Assert.Equal(uncovered, c.Uncovered);
    }
}
