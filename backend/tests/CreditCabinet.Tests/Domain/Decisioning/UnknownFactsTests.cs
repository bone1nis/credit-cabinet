using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Domain.Decisioning;

public class UnknownFactsTests
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Missing_score_never_allows_conditions_and_does_not_mask_a_stop(bool stop)
    {
        var input = TestData.Input(95) with
        {
            Scoring = null,
            CompanyStatus = stop ? CompanyStatus.Bankrupt : CompanyStatus.Active,
        };
        var rules = new DecisionRules();
        var result = DecisionEngine.Decide(input, rules);
        Assert.Equal(stop ? DecisionKind.Decline : (DecisionKind?)null, result.Outcome?.Kind);
        Assert.Contains(DecisionEngine.ValidateCandidate(input, rules, 2_000_000, 60, forAnalyst: true),
            text => text.Contains("Нет оценки риска"));
        Assert.DoesNotContain(DecisionEngine.EvaluateAlternatives(input, rules, forAnalyst: true), a => a.IsAllowed);
    }

    [Fact]
    public void Revenue_far_from_the_registry_is_a_data_obstacle_in_diagnosis_but_does_not_block_conditions()
    {
        var form = TestData.BakeryForm();
        form = form with { Revenue = 3_233 };
        var input = TestData.Input(80, form) with { FnsRevenue12m = 17_600_000 };
        var diagnosis = DecisionEngine.Diagnose(input, new DecisionRules());
        var finding = Assert.Single(diagnosis.Obstacles, o => o.Code == "revenue_registry_mismatch");
        Assert.Equal(("data", "unknown"), (finding.Category, finding.Confirmation));
        Assert.Contains("form.revenue", finding.Fields);
        // проверка условий сотрудником этим препятствием не блокируется (оно только для диагностики)
        Assert.DoesNotContain(DecisionEngine.ValidateCandidate(input, new DecisionRules(), 1_000_000, 24, forAnalyst: true),
            text => text.Contains("ФНС"));
    }

    [Theory]
    [InlineData("status", "companyStatus:")]
    [InlineData("age", "businessAgeMonths:")]
    [InlineData("history", "currentOverdueDays:")]
    public void Unknown_fact_does_not_become_a_passing_value(string missing, string field)
    {
        var input = TestData.Input(95);
        input = input with { Form = input.Form with { Amount = 2_000_000 } };
        input = missing switch
        {
            "status" => input with { CompanyStatus = null },
            "age" => input with { BusinessAgeMonths = null },
            _ => input with { CurrentOverdueDays = null, MaxOverdueDays12m = null },
        };
        var result = DecisionEngine.Decide(input, new DecisionRules());
        Assert.True(result.NeedsHuman);
        Assert.Contains(result.Trace, line => line.StartsWith(field));
        Assert.Contains(DecisionEngine.ValidateCandidate(input, new DecisionRules(), 2_000_000, 60), line => line.StartsWith(field));
        Assert.Empty(DecisionEngine.EvaluateAlternatives(input, new DecisionRules()));
    }

    [Fact]
    public void Known_stop_is_not_masked_by_other_unknown_facts()
    {
        var input = TestData.Input(95) with { CompanyStatus = CompanyStatus.Bankrupt, BusinessAgeMonths = null, CurrentOverdueDays = null };
        var result = DecisionEngine.Decide(input, new DecisionRules());
        Assert.Equal(DecisionKind.Decline, result.Outcome!.Kind);
        Assert.Contains(DeclineReason.CompanyStatus, result.Outcome.DeclineReasons!);
        var errors = DecisionEngine.ValidateCandidate(input, new DecisionRules(), 2_000_000, 60);
        Assert.Contains(errors, line => line.StartsWith("Стоп-фактор"));
        Assert.Contains(errors, line => line.StartsWith("businessAgeMonths:"));
        Assert.Contains(errors, line => line.StartsWith("currentOverdueDays:"));
    }

    [Fact]
    public void Unknown_status_is_not_itself_a_confirmed_stop() =>
        Assert.Null(DecisionEngine.CheckStopFactors(null, null, null, new DecisionRules()));
}
