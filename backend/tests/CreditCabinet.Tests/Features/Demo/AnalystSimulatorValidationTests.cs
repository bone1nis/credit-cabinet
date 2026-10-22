using System.Text.Json;
using CreditCabinet.Api.Features.Demo;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Tests.Support;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Tests.Features.Demo;

public class AnalystSimulatorValidationTests
{
    [Theory]
    [InlineData("approve", "rules")]
    [InlineData("approve", "llm")]
    [InlineData("load", "rules")]
    [InlineData("revenue", "rules")]
    [InlineData("overdue", "llm")]
    [InlineData("low_score", "llm")]
    [InlineData("unknown_score", "rules")]
    [InlineData("unknown_payments", "rules")]
    [InlineData("purpose", "rules")]
    [InlineData("unknown_registry", "rules")]
    [InlineData("unknown_history", "llm")]
    [InlineData("unknown_age", "rules")]
    public void Unverified_conditions_are_not_applied_regardless_of_draft_source(string fault, string source)
    {
        var app = TestData.InManualReview();
        TestData.SetKnownFacts(app);
        var rules = new DecisionRules();
        if (fault != "unknown_score") app.SetScoring(TestData.Score(fault == "low_score" ? 40 : 64));
        if (fault == "unknown_payments") app.ReplaceForm(app.Form with { Payments = null });
        if (fault == "purpose") app.ReplaceForm(app.Form with { Purpose = "Несовместимая цель" });
        if (fault == "unknown_registry") app.SetEnrichment(app.Enrichment! with { Registry = null });
        if (fault == "unknown_history") app.SetEnrichment(app.Enrichment! with { CreditHistory = null });
        if (fault == "unknown_age")
        {
            app.SetEnrichment(app.Enrichment! with { Registry = app.Enrichment.Registry! with { RegisteredAt = "" } });
            app.ReplaceForm(app.Form with { Company = app.Form.Company! with { RegisteredAt = "" } });
        }
        if (fault == "revenue") rules.MaxAmountToRevenue = 0.1;
        if (fault == "overdue") app.SetEnrichment(app.Enrichment! with { CreditHistory = app.Enrichment.CreditHistory! with { CurrentOverdueDays = 91 } });
        app.SetAiDraft(new AiDraft
        {
            Source = source, Recommendation = fault == "approve" ? DecisionKind.Approve : DecisionKind.CounterOffer,
            Amount = fault == "load" ? 4_000_000 : 3_600_000, Term = 48, OfferReason = OfferReason.Dti,
            CommentForClient = "Предлагаем условия после проверки исходных сведений.",
        });
        var before = JsonSerializer.Serialize(app);
        Assert.False(Simulator(rules).TryDecide(app));
        Assert.Equal(before, JsonSerializer.Serialize(app));
    }

    [Fact]
    public void Verified_borderline_candidate_is_applied_once()
    {
        var app = TestData.InManualReview();
        TestData.SetKnownFacts(app);
        app.SetScoring(TestData.Score(64));
        app.SetAiDraft(new AiDraft
        {
            Source = "rules", Recommendation = DecisionKind.CounterOffer,
            Amount = 3_600_000, Term = 48, OfferReason = OfferReason.Dti,
            CommentForClient = "Меньшая сумма на больший срок проходит проверку нагрузки.",
        });
        var simulator = Simulator(new DecisionRules());
        Assert.True(simulator.TryDecide(app));
        Assert.Equal(ApplicationStatus.CounterOffer, app.Status);
        Assert.Equal(3_600_000, app.Offer!.Amount);
        Assert.Equal(48, app.Offer.Term);
        var applied = JsonSerializer.Serialize(app);
        Assert.False(simulator.TryDecide(app));
        Assert.Equal(applied, JsonSerializer.Serialize(app));
    }

    [Fact]
    public void Decline_does_not_require_score_or_financial_eligibility()
    {
        var app = TestData.InManualReview();
        app.SetAiDraft(new AiDraft
        {
            Source = "rules", Recommendation = DecisionKind.Decline,
            DeclineReasons = [DeclineReason.CompanyStatus],
            CommentForClient = "Компания находится в банкротстве, кредит недоступен.",
        });
        Assert.True(Simulator(new DecisionRules()).TryDecide(app));
        Assert.Equal(ApplicationStatus.Declined, app.Status);
    }

    private static AnalystSimulator Simulator(DecisionRules rules) => new(
        TestData.Catalog, Options.Create(rules), new FixedClock(), NullLogger<AnalystSimulator>.Instance);

    private sealed class FixedClock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => TestData.Now;
    }
}
