using CreditCabinet.Api.Features.Applications.Assistance;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Features.Applications;

public class RulesDraftBuilderTests
{
    [Theory]
    [InlineData(64, 3_600_000)] // пограничная зона: ставка 21%
    [InlineData(80, 3_800_000)] // высокая зона: ставка 18%
    public void Affordable_candidate_is_a_draft_for_the_analyst(int score, long expectedAmount)
    {
        var app = Application(score);
        var draft = Build(app);
        Assert.Equal(DecisionKind.CounterOffer, draft.Recommendation);
        Assert.Equal(expectedAmount, draft.Amount);
        Assert.Equal(48, draft.Term);
        Assert.Empty(DecisionEngine.ValidateCandidate(
            ApplicationFacts.BuildDecisionInput(app, TestData.Equipment, app.Scoring!, TestData.Now, rules: new DecisionRules()),
            new DecisionRules(), draft.Amount!.Value, draft.Term!.Value, forAnalyst: true));
        if (score == 64) Assert.Contains(draft.Verify, v => v.Contains("Пограничная оценка"));
        Assert.Equal(ApplicationStatus.Draft, app.Status); // построение подсказки не принимает решение
        Assert.Equal(4_500_000, app.Form.Amount);
    }

    [Fact]
    public void Revenue_violation_excludes_candidate_even_when_payment_fits()
    {
        var draft = Build(Application(), new DecisionRules { MaxAmountToRevenue = 0.1 });
        AssertUnconfirmed(draft);
        Assert.Contains(draft.Verify, v => v.Contains("Сумма к выручке"));
    }

    [Fact]
    public void Product_minimum_does_not_make_unaffordable_candidate_valid()
    {
        var form = TestData.BakeryForm();
        form = form with { Expenses = form.Revenue };
        var draft = Build(Application(form: form));
        AssertUnconfirmed(draft);
        Assert.Contains(draft.Verify, v => v.Contains("Долговая нагрузка"));
    }

    [Fact]
    public void Unknown_payments_do_not_produce_counter_offer()
    {
        var form = TestData.BakeryForm();
        form = form with { Payments = null };
        var draft = Build(Application(form: form));
        AssertUnconfirmed(draft);
        Assert.Contains(draft.Verify, v => v.Contains("payments:"));
    }

    [Fact]
    public void Missing_score_does_not_confirm_conditions()
    {
        var draft = Build(TestData.Draft());
        AssertUnconfirmed(draft);
        Assert.Contains(draft.Verify, v => v.Contains("Нет оценки риска"));
    }

    [Fact]
    public void Known_stop_is_preserved_even_without_score_and_finances()
    {
        var form = TestData.BakeryForm();
        form = form with { Payments = null };
        var app = TestData.Draft(form);
        app.SetEnrichment(new EnrichmentSnapshot
        {
            Registry = new RegistryRecord { Status = CompanyStatus.Bankrupt, RegisteredAt = "2021-03-15" },
        });
        var draft = Build(app);
        Assert.Equal(DecisionKind.Decline, draft.Recommendation);
        Assert.Contains(DeclineReason.CompanyStatus, draft.DeclineReasons);
        Assert.Empty(draft.Documents);
        Assert.Null(draft.Amount);
    }

    [Theory]
    [InlineData(CompanyStatus.Bankrupt, 0, 80, DeclineReason.CompanyStatus)]
    [InlineData(CompanyStatus.Active, 91, 80, DeclineReason.Overdue)]
    [InlineData(CompanyStatus.Active, 0, 40, DeclineReason.LowScore)]
    public void Confirmed_decline_is_not_replaced_with_terms_or_document_request(
        CompanyStatus status, int overdue, int score, DeclineReason reason)
    {
        var form = TestData.BakeryForm();
        form = form with { Amount = 2_000_000 }; // платёж сам по себе проходит
        var app = Application(score, form);
        app.SetEnrichment(new EnrichmentSnapshot
        {
            Registry = new RegistryRecord { Status = status, RegisteredAt = "2021-03-15" },
            CreditHistory = new CreditHistoryRecord { CurrentOverdueDays = overdue },
        });
        var draft = Build(app);
        Assert.Equal(DecisionKind.Decline, draft.Recommendation);
        Assert.Contains(reason, draft.DeclineReasons);
        Assert.Null(draft.Amount);
        Assert.Empty(draft.Documents);
    }

    [Fact]
    public void Affordable_original_terms_still_require_complete_valid_form()
    {
        var form = TestData.BakeryForm();
        form = form with { Amount = 2_000_000, Debt = null };
        var draft = Build(Application(form: form));
        AssertUnconfirmed(draft);
        Assert.Contains(draft.Verify, v => v.StartsWith("debt:"));
    }

    private static LoanApplication Application(int score = 80, ApplicationForm? form = null)
    {
        var app = TestData.Draft(form);
        TestData.SetKnownFacts(app);
        app.SetScoring(TestData.Score(score));
        return app;
    }

    private static AiDraft Build(LoanApplication app, DecisionRules? rules = null) =>
        RulesDraftBuilder.Build(app, TestData.Equipment, rules ?? new DecisionRules(), TestData.Now);

    private static void AssertUnconfirmed(AiDraft draft)
    {
        Assert.Equal(DecisionKind.RequestDocuments, draft.Recommendation);
        Assert.Null(draft.Amount);
        Assert.Null(draft.Term);
        Assert.Null(draft.OfferReason);
        Assert.Equal([DocumentKey.Osv], draft.Documents);
    }
}
