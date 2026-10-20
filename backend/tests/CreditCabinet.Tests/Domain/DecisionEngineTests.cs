using CreditCabinet.Domain;

namespace CreditCabinet.Tests.Domain;

public class DecisionEngineTests
{
    private static readonly DecisionRules Rules = new();

    [Fact]
    public void Borderline_score_goes_to_analyst()
    {
        // docs/04: Пекарня, оценка 64 — пограничная зона.
        var result = DecisionEngine.Decide(TestData.Input(64), Rules);
        Assert.True(result.NeedsHuman);
        Assert.Contains(result.Trace, t => t.Contains("пограничная"));
    }

    [Fact]
    public void Low_score_is_declined_with_factors_in_the_comment()
    {
        var scoring = TestData.Score(40, ("negative", "Есть просрочки"));
        var result = DecisionEngine.Decide(TestData.Input(40, scoring: scoring), Rules);
        Assert.Equal(DecisionKind.Decline, result.Outcome!.Kind);
        Assert.Contains(DeclineReason.LowScore, result.Outcome.DeclineReasons!);
        Assert.Contains("есть просрочки", result.Outcome.Comment);
    }

    [Fact]
    public void High_score_with_affordable_amount_is_approved()
    {
        var form = TestData.BakeryForm();
        form.Amount = 2_000_000;
        form.Term = 24;
        var result = DecisionEngine.Decide(TestData.Input(78, form), Rules);
        Assert.Equal(DecisionKind.Approve, result.Outcome!.Kind);
    }

    [Fact]
    public void High_score_with_too_heavy_load_gets_counter_offer()
    {
        var result = DecisionEngine.Decide(TestData.Input(80), Rules); // 4,5 млн: нагрузка 47% > 35%
        var outcome = result.Outcome!;
        Assert.Equal(DecisionKind.CounterOffer, outcome.Kind);
        Assert.Equal(3_700_000, outcome.Amount);
        Assert.Equal(48, outcome.Term);
        Assert.Equal(OfferReason.Dti, outcome.OfferReason);
    }

    [Fact]
    public void Medium_score_with_affordable_amount_has_no_auto_rule()
    {
        var form = TestData.BakeryForm();
        form.Amount = 2_000_000;
        form.Term = 24;
        Assert.True(DecisionEngine.Decide(TestData.Input(68, form), Rules).NeedsHuman);
    }

    [Theory]
    [InlineData(CompanyStatus.Liquidated, 55, 0, DeclineReason.CompanyStatus)]
    [InlineData(CompanyStatus.Bankrupt, 55, 0, DeclineReason.CompanyStatus)]
    [InlineData(CompanyStatus.Active, 55, 120, DeclineReason.Overdue)]
    [InlineData(CompanyStatus.Active, 2, 0, DeclineReason.BusinessAge)]
    public void Stop_factors_decline_regardless_of_score(CompanyStatus status, int age, int overdue, DeclineReason expected)
    {
        var result = DecisionEngine.Decide(TestData.Input(95, ageMonths: age, overdue: overdue, status: status), Rules);
        Assert.Equal(DecisionKind.Decline, result.Outcome!.Kind);
        Assert.Contains(expected, result.Outcome.DeclineReasons!);
    }

    [Fact]
    public void Overdue_of_exactly_the_limit_is_not_a_stop_factor() =>
        Assert.NotEqual(DecisionKind.Decline, DecisionEngine.Decide(TestData.Input(80, overdue: 90), Rules).Outcome?.Kind);

    [Fact]
    public void Thresholds_are_configurable()
    {
        var strict = new DecisionRules { LowScoreBelow = 70, MediumScoreMin = 80, HighScoreMin = 90 };
        Assert.Equal(DecisionKind.Decline, DecisionEngine.Decide(TestData.Input(64), strict).Outcome!.Kind);
    }

    [Fact]
    public void Decision_never_returns_an_invalid_counter_offer()
    {
        // сумма на минимуме продукта: меньше предложить нельзя — решает человек
        var form = TestData.BakeryForm();
        form.Amount = 300_000;
        form.Term = 12;
        form.Expenses = 17_900_000;
        var result = DecisionEngine.Decide(TestData.Input(80, form), Rules);
        Assert.True(result.NeedsHuman || result.Outcome!.Amount < form.Amount);
    }
}
