using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Features.Applications;

public class ApplicationFactsTests
{
    [Theory]
    [InlineData("registry")]
    [InlineData("history")]
    [InlineData("date")]
    [InlineData("growth")]
    [InlineData("okved")]
    [InlineData("revenue")]
    [InlineData("expenses")]
    [InlineData("amount")]
    [InlineData("term")]
    public void Score_request_is_not_created_with_unknown_required_data(string missing)
    {
        var app = TestData.Draft();
        TestData.SetKnownFacts(app);
        app.SetEnrichment(app.Enrichment! with { Registry = app.Enrichment.Registry! with { RevenueGrowth = 0 } });
        switch (missing)
        {
            case "registry": app.SetEnrichment(app.Enrichment! with { Registry = null }); break;
            case "history": app.SetEnrichment(app.Enrichment! with { CreditHistory = null }); break;
            case "date": app.SetEnrichment(app.Enrichment! with { Registry = app.Enrichment.Registry! with { RegisteredAt = "invalid" } }); break;
            case "growth": app.SetEnrichment(app.Enrichment! with { Registry = app.Enrichment.Registry! with { RevenueGrowth = null } }); break;
            case "okved": app.SetEnrichment(app.Enrichment! with { Registry = app.Enrichment.Registry! with { Okved = "" } }); app.ReplaceForm(app.Form with { Company = app.Form.Company! with { Okved = "" } }); break;
            case "revenue": app.ReplaceForm(app.Form with { Revenue = null }); break;
            case "expenses": app.ReplaceForm(app.Form with { Expenses = null }); break;
            case "amount": app.ReplaceForm(app.Form with { Amount = null }); break;
            case "term": app.ReplaceForm(app.Form with { Term = null }); break;
        }
        Assert.Null(ApplicationFacts.BuildScoreRequest(app, TestData.Now));
    }

    [Fact]
    public void Known_zero_values_are_sent_and_candidate_terms_override_form_without_mutation()
    {
        var app = TestData.Draft();
        TestData.SetKnownFacts(app);
        app.SetEnrichment(app.Enrichment! with { Registry = app.Enrichment.Registry! with { RevenueGrowth = 0 } });
        app.SetEnrichment(app.Enrichment! with { Registry = app.Enrichment.Registry! with { Okved = "10.71" } });
        var request = ApplicationFacts.BuildScoreRequest(app, TestData.Now, 2_000_000, 60);
        Assert.NotNull(request);
        Assert.Equal(0, request.RevenueGrowth);
        Assert.Equal(0, request.TotalDebt);
        Assert.Equal(0, request.MonthlyDebtPayments);
        Assert.Equal(0, request.CurrentOverdueDays);
        Assert.Equal(0, request.MaxOverdueDays12m);
        Assert.Equal(2_000_000, request.RequestedAmount);
        Assert.Equal(60, request.TermMonths);
        Assert.Equal(4_500_000, app.Form.Amount);
        Assert.Equal(36, app.Form.Term);
    }

    [Fact]
    public void Missing_sources_and_date_remain_unknown_for_decision_rules()
    {
        var app = TestData.Draft();
        app.ReplaceForm(app.Form with { Company = app.Form.Company! with { RegisteredAt = "" } });
        var input = ApplicationFacts.BuildDecisionInput(app, TestData.Equipment, TestData.Score(95), TestData.Now);
        Assert.Null(input.CompanyStatus);
        Assert.Null(input.BusinessAgeMonths);
        Assert.Null(input.CurrentOverdueDays);
        Assert.Null(input.MaxOverdueDays12m);
        Assert.True(DecisionEngine.Decide(input, new DecisionRules()).NeedsHuman);
    }

    [Fact]
    public void Known_zero_overdue_is_distinct_from_missing_history()
    {
        var app = TestData.Draft();
        TestData.SetKnownFacts(app);
        var input = ApplicationFacts.BuildDecisionInput(app, TestData.Equipment, TestData.Score(80), TestData.Now);
        Assert.Equal(CompanyStatus.Active, input.CompanyStatus);
        Assert.True(input.BusinessAgeMonths > 0);
        Assert.Equal(0, input.CurrentOverdueDays);
        Assert.Equal(0, input.MaxOverdueDays12m);
        Assert.Empty(DecisionEngine.ValidateCandidate(input, new DecisionRules(), 2_000_000, 60));
    }
}
