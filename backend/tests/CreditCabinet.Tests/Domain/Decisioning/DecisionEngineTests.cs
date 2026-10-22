using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Pricing;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Domain.Decisioning;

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
    public void Declared_revenue_far_from_the_registry_is_checked_by_a_human_instead_of_declined_by_score()
    {
        // Концепция: противоречивые сведения требуют проверки, а не автоматического категоричного отказа.
        var form = TestData.BakeryForm();
        form = form with { Revenue = 3_233 };
        var scoring = TestData.Score(0, ("negative", "Запрошенная сумма велика"));
        var input = TestData.Input(0, form, scoring: scoring) with { FnsRevenue12m = 17_600_000 };
        var result = DecisionEngine.Decide(input, Rules);
        Assert.True(result.NeedsHuman);
        Assert.Contains(result.Trace, t => t.Contains("расходится с данными ФНС"));
        // при согласованной выручке низкая оценка по-прежнему даёт отказ по правилам ТЗ
        var consistent = DecisionEngine.Decide(TestData.Input(0, TestData.BakeryForm(), scoring: scoring) with { FnsRevenue12m = 17_600_000 }, Rules);
        Assert.Equal(DecisionKind.Decline, consistent.Outcome!.Kind);
    }

    [Fact]
    public void High_score_with_affordable_amount_is_approved()
    {
        var form = TestData.BakeryForm();
        form = form with { Amount = 2_000_000, Term = 24 };
        var result = DecisionEngine.Decide(TestData.Input(78, form), Rules);
        Assert.Equal(DecisionKind.Approve, result.Outcome!.Kind);
    }

    [Theory]
    [InlineData("amount", "amount:")]
    [InlineData("term", "term:")]
    [InlineData("purpose", "purpose:")]
    [InlineData("consent", "consent:")]
    public void Affordable_original_request_is_rechecked_against_current_product_and_form(string fault, string field)
    {
        var form = TestData.BakeryForm();
        form = form with { Amount = 2_000_000 };
        var input = TestData.Input(95, form);
        switch (fault)
        {
            case "amount": input = input with { Product = TestData.Equipment with { MaxAmount = 1_000_000 } }; break;
            case "term": input = input with { Product = TestData.Equipment with { MaxTerm = 24 } }; break;
            case "purpose": input = input with { Form = form with { Purpose = "Цель другого продукта" } }; break;
            case "consent": input = input with { Form = form with { Consent = false } }; break;
        }
        var result = DecisionEngine.Decide(input, Rules);
        Assert.True(result.NeedsHuman);
        Assert.Contains(result.Trace, line => line.StartsWith(field));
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
        form = form with { Amount = 2_000_000, Term = 24 };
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
        form = form with { Amount = 300_000, Term = 12, Expenses = 17_900_000 };
        var result = DecisionEngine.Decide(TestData.Input(80, form), Rules);
        Assert.True(result.NeedsHuman || result.Outcome!.Amount < form.Amount);
    }

    [Fact]
    public void Counter_offer_is_excluded_when_revenue_limit_still_fails()
    {
        var rules = new DecisionRules { MaxAmountToRevenue = 0.1 };
        var result = DecisionEngine.Decide(TestData.Input(80), rules);
        Assert.True(result.NeedsHuman);
        Assert.Contains(result.Trace, t => t.Contains("Кандидат исключён: Сумма к выручке"));
    }

    [Fact]
    public void Counter_offer_at_product_minimum_is_excluded_when_load_still_fails()
    {
        var form = TestData.BakeryForm();
        form = form with { Expenses = 17_900_000 };
        var result = DecisionEngine.Decide(TestData.Input(80, form), Rules);
        Assert.True(result.NeedsHuman);
        Assert.Contains(result.Trace, t => t.Contains("Кандидат исключён: Долговая нагрузка"));
    }

    [Fact]
    public void Same_amount_on_longer_term_can_pass_without_changing_original_form()
    {
        var form = TestData.BakeryForm();
        form = form with { Amount = 3_500_000, Term = 12 };
        Assert.True(LoanMath.DebtLoad(LoanMath.RequestedPayment(form, TestData.Equipment), form) > Rules.MaxDebtLoad);
        Assert.Empty(DecisionEngine.ValidateCandidate(TestData.Input(80, form), Rules, 3_500_000, 60));
        Assert.Equal(3_500_000, form.Amount);
        Assert.Equal(12, form.Term);
    }

    [Theory]
    [InlineData(31_000_000, 60, "amount:")]
    [InlineData(200_000, 60, "amount:")]
    [InlineData(2_000_000, 61, "term:")]
    [InlineData(2_000_000, 11, "term:")]
    public void Candidate_must_fit_product_limits(long amount, int term, string field)
    {
        var errors = DecisionEngine.ValidateCandidate(TestData.Input(80), Rules, amount, term);
        Assert.Contains(errors, e => e.StartsWith(field));
    }

    [Fact]
    public void Longer_term_does_not_remove_amount_to_revenue_limit()
    {
        var input = TestData.Input(80);
        var errors = DecisionEngine.ValidateCandidate(input, new DecisionRules { MaxAmountToRevenue = 0.1 }, 3_500_000, 60);
        Assert.Contains(errors, e => e.StartsWith("Сумма к выручке"));
        Assert.DoesNotContain(errors, e => e.StartsWith("Долговая нагрузка"));
    }

    [Theory]
    [InlineData(CompanyStatus.Bankrupt, 55, 0)]
    [InlineData(CompanyStatus.Active, 2, 0)]
    [InlineData(CompanyStatus.Active, 55, 91)]
    public void Affordable_candidate_cannot_bypass_stop_factors(CompanyStatus status, int age, int overdue)
    {
        var input = TestData.Input(95, ageMonths: age, overdue: overdue, status: status);
        Assert.Contains(DecisionEngine.ValidateCandidate(input, Rules, 2_000_000, 60), e => e.StartsWith("Стоп-фактор"));
    }

    [Theory]
    [InlineData(40)]
    [InlineData(64)]
    public void Candidate_cannot_bypass_score_zone(int score) =>
        Assert.Contains(DecisionEngine.ValidateCandidate(TestData.Input(score), Rules, 2_000_000, 60),
            e => e.StartsWith("Оценка риска"));

    [Theory]
    [InlineData(40, 0, false)]
    [InlineData(64, 0, true)]
    [InlineData(64, 91, false)]
    public void Analyst_context_only_allows_borderline_review_without_bypassing_stops(int score, int overdue, bool allowed)
    {
        var errors = DecisionEngine.ValidateCandidate(TestData.Input(score, overdue: overdue), Rules,
            2_000_000, 60, forAnalyst: true);
        Assert.Equal(allowed, errors.Count == 0);
    }

    [Theory]
    [InlineData("revenue")]
    [InlineData("expenses")]
    [InlineData("payments")]
    [InlineData("debt")]
    public void Missing_financial_value_does_not_become_zero(string field)
    {
        var form = TestData.BakeryForm();
        switch (field)
        {
            case "revenue": form = form with { Revenue = null }; break;
            case "expenses": form = form with { Expenses = null }; break;
            case "payments": form = form with { Payments = null }; break;
            case "debt": form = form with { Debt = null }; break;
        }
        var input = TestData.Input(80, form);
        Assert.Contains(DecisionEngine.ValidateCandidate(input, Rules, 2_000_000, 60), e => e.StartsWith(field + ":"));
        Assert.True(DecisionEngine.Decide(input, Rules).NeedsHuman);
        var stopped = input with { CurrentOverdueDays = 91 };
        Assert.Equal(DecisionKind.Decline, DecisionEngine.Decide(stopped, Rules).Outcome!.Kind);
        Assert.Contains(DecisionEngine.ValidateCandidate(stopped, Rules, 2_000_000, 60), e => e.StartsWith("Стоп-фактор"));
    }

    [Fact]
    public void Candidate_preserves_purpose_and_financial_validation()
    {
        var form = TestData.BakeryForm();
        form = form with { Purpose = "Несовместимая цель", Payments = -1 };
        var errors = DecisionEngine.ValidateCandidate(TestData.Input(80, form), Rules, 2_000_000, 60);
        Assert.Contains(errors, e => e.StartsWith("purpose:"));
        Assert.Contains(errors, e => e.StartsWith("payments:"));
    }
}
