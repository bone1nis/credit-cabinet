using System.Text.Json;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Domain.Decisioning;

public class AlternativeEvaluationTests
{
    [Fact]
    public void Two_types_are_independently_checked_without_mutating_the_request()
    {
        var input = Input();
        var before = JsonSerializer.Serialize(input);
        var results = DecisionEngine.EvaluateAlternatives(input, new DecisionRules());
        Assert.Collection(results,
            smaller =>
            {
                Assert.Equal(AlternativeKind.LowerAmount, smaller.Kind);
                Assert.Equal(3_000_000, smaller.Amount);
                Assert.Equal(36, smaller.Term);
                Assert.True(smaller.IsAllowed);
            },
            longer =>
            {
                Assert.Equal(AlternativeKind.LongerTerm, longer.Kind);
                Assert.Equal(4_000_000, longer.Amount);
                Assert.Equal(60, longer.Term);
                Assert.True(longer.IsAllowed);
            });
        Assert.Equal(before, JsonSerializer.Serialize(input));
    }

    [Fact]
    public void Product_amount_limit_is_not_removed_by_longer_term()
    {
        var input = Input() with { Product = TestData.Equipment with { MaxAmount = 3_000_000 } };
        var results = DecisionEngine.EvaluateAlternatives(input, new DecisionRules());
        Assert.Single(results, r => r.IsAllowed);
        var longer = Assert.Single(results, r => r.Kind == AlternativeKind.LongerTerm);
        Assert.False(longer.IsAllowed);
        Assert.Contains(longer.Violations, v => v.StartsWith("amount:"));
    }

    [Fact]
    public void Revenue_limit_is_not_removed_by_good_payment()
    {
        var results = DecisionEngine.EvaluateAlternatives(Input(), new DecisionRules { MaxAmountToRevenue = 0.1 });
        var smaller = Assert.Single(results, r => r.IsAllowed);
        Assert.Equal(1_800_000, smaller.Amount);
        var longer = Assert.Single(results, r => r.Kind == AlternativeKind.LongerTerm);
        Assert.Contains(longer.Violations, v => v.StartsWith("Сумма к выручке"));
        Assert.DoesNotContain(longer.Violations, v => v.StartsWith("Долговая нагрузка"));
    }

    [Theory]
    [InlineData(CompanyStatus.Bankrupt, 55, 0)]
    [InlineData(CompanyStatus.Active, 2, 0)]
    [InlineData(CompanyStatus.Active, 55, 91)]
    public void No_alternative_is_allowed_with_a_confirmed_stop(CompanyStatus status, int age, int overdue)
    {
        var input = Input() with { CompanyStatus = status, BusinessAgeMonths = age, CurrentOverdueDays = overdue };
        var results = DecisionEngine.EvaluateAlternatives(input, new DecisionRules());
        Assert.NotEmpty(results);
        Assert.All(results, r =>
        {
            Assert.False(r.IsAllowed);
            Assert.Contains(r.Violations, v => v.StartsWith("Стоп-фактор"));
        });
    }

    [Fact]
    public void Maximum_term_is_never_exceeded()
    {
        var input = Input();
        input = input with { Form = input.Form with { Amount = 4_500_000 } };
        input = input with { Form = input.Form with { Term = 60 } };
        var results = DecisionEngine.EvaluateAlternatives(input, new DecisionRules());
        Assert.Single(results);
        Assert.Equal(AlternativeKind.LowerAmount, results[0].Kind);
        Assert.Equal(60, results[0].Term);
        Assert.True(results[0].IsAllowed);
    }

    [Fact]
    public void Passing_original_request_does_not_create_artificial_alternatives()
    {
        var input = Input();
        input = input with { Form = input.Form with { Amount = 2_000_000 } };
        Assert.Empty(DecisionEngine.EvaluateAlternatives(input, new DecisionRules()));
    }

    [Theory]
    [InlineData("revenue")]
    [InlineData("expenses")]
    [InlineData("payments")]
    [InlineData("debt")]
    public void Unknown_finances_do_not_generate_candidates(string field)
    {
        var input = Input();
        switch (field)
        {
            case "revenue": input = input with { Form = input.Form with { Revenue = null } }; break;
            case "expenses": input = input with { Form = input.Form with { Expenses = null } }; break;
            case "payments": input = input with { Form = input.Form with { Payments = null } }; break;
            case "debt": input = input with { Form = input.Form with { Debt = null } }; break;
        }
        Assert.Empty(DecisionEngine.EvaluateAlternatives(input, new DecisionRules()));
    }

    [Fact]
    public void Negative_cash_flow_does_not_generate_a_fake_smaller_amount()
    {
        var input = Input();
        input = input with { Form = input.Form with { Expenses = input.Form.Revenue } };
        var results = DecisionEngine.EvaluateAlternatives(input, new DecisionRules());
        var excluded = Assert.Single(results);
        Assert.Equal(AlternativeKind.LongerTerm, excluded.Kind);
        Assert.False(excluded.IsAllowed);
    }

    [Fact]
    public void Analyst_context_preserves_borderline_rules_without_auto_approval()
    {
        var input = Input() with { Scoring = TestData.Score(64) };
        var automatic = DecisionEngine.EvaluateAlternatives(input, new DecisionRules());
        var manual = DecisionEngine.EvaluateAlternatives(input, new DecisionRules(), forAnalyst: true);
        Assert.Equal(2, automatic.Count);
        Assert.Equal(2, manual.Count);
        Assert.All(automatic, r => Assert.False(r.IsAllowed));
        Assert.All(manual, r => Assert.True(r.IsAllowed));
        Assert.True(DecisionEngine.Decide(input, new DecisionRules()).NeedsHuman);
    }

    [Fact]
    public void Request_between_rounding_steps_can_still_reach_product_minimum()
    {
        var input = Input();
        input = input with { Form = input.Form with { Amount = 350_000 } };
        input = input with { Form = input.Form with { Term = 12 } };
        input = input with { Form = input.Form with { Revenue = 1_800_000 } };
        input = input with { Form = input.Form with { Expenses = 840_000 } };
        input = input with { Form = input.Form with { Payments = 0 } };
        var smaller = Assert.Single(DecisionEngine.EvaluateAlternatives(input, new DecisionRules()),
            r => r.Kind == AlternativeKind.LowerAmount);
        Assert.Equal(300_000, smaller.Amount);
        Assert.True(smaller.IsAllowed);
    }

    private static DecisionInput Input()
    {
        var input = TestData.Input(80);
        input = input with { Form = input.Form with { Amount = 4_000_000 } };
        return input;
    }
}
