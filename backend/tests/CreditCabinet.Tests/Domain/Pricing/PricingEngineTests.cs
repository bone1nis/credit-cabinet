using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Pricing;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Tests.Domain.Pricing;

public class PricingEngineTests
{
    private static readonly DecisionRules Rules = new();

    private static ApplicationForm Form(long payments = 45_000) =>
        new() { Revenue = 18_000_000, Expenses = 12_600_000, Debt = 800_000, Payments = payments };

    private static ScoringSnapshot Score(int score) => new() { Score = score };

    [Fact]
    public void Base_rate_is_unchanged_for_medium_zone_without_other_factors()
    {
        var quote = PricingEngine.Quote(0.19, Form(payments: 0), 60, Score(70), Rules);
        Assert.Equal(0.19, quote.Rate);
        Assert.Empty(quote.Adjustments);
        Assert.True(quote.Complete);
    }

    [Theory]
    [InlineData(80, 0.18, "risk_high_zone")]
    [InlineData(64, 0.21, "risk_borderline_zone")]
    public void Risk_zone_moves_the_rate_with_a_stated_reason(int score, double expected, string code)
    {
        var quote = PricingEngine.Quote(0.19, Form(payments: 0), 60, Score(score), Rules);
        Assert.Equal(expected, quote.Rate);
        Assert.Equal(code, Assert.Single(quote.Adjustments).Code);
        Assert.Equal("demo-1", quote.PolicyVersion);
    }

    [Fact]
    public void Premiums_are_capped_by_the_policy_bound()
    {
        // пограничная зона +2, нагрузка +1, молодая компания +1 = +4 п. п., предел +3
        var quote = PricingEngine.Quote(0.19, Form(payments: 150_000), 10, Score(60), Rules);
        Assert.Equal(3, quote.Adjustments.Count);
        Assert.Equal(0.22, quote.Rate);
    }

    [Fact]
    public void Unknown_facts_are_not_guessed_and_make_the_quote_incomplete()
    {
        var quote = PricingEngine.Quote(0.19, new ApplicationForm(), null, null, Rules);
        Assert.Equal(0.19, quote.Rate);
        Assert.Empty(quote.Adjustments);
        Assert.False(quote.Complete);
    }

    [Fact]
    public void Rate_does_not_depend_on_requested_amount_or_term()
    {
        var a = Form(); a = a with { Amount = 1_000_000 }; a = a with { Term = 12 };
        var b = Form(); b = b with { Amount = 9_000_000 }; b = b with { Term = 60 };
        Assert.Equal(PricingEngine.Quote(0.19, a, 60, Score(64), Rules).Rate, PricingEngine.Quote(0.19, b, 60, Score(64), Rules).Rate);
    }
}
