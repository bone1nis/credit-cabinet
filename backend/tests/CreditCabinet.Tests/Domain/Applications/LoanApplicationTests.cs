using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Domain.Applications;

public class LoanApplicationTests
{
    private static readonly DecisionRules Rules = new();
    private static DateTime Later => TestData.Now.AddMinutes(5);

    [Fact]
    public void Submit_writes_history_and_validates_the_form()
    {
        var app = TestData.Draft();
        app.Submit(TestData.Catalog, Later);
        Assert.Equal(ApplicationStatus.Submitted, app.Status);
        Assert.Equal([ApplicationStatus.Draft, ApplicationStatus.Submitted], app.History.Select(h => h.To));

        var incomplete = TestData.Draft(new ApplicationForm { Amount = 100 });
        var ex = Assert.Throws<DomainException>(() => incomplete.Submit(TestData.Catalog, Later));
        Assert.Equal(DomainErrorKind.Validation, ex.Kind);
        Assert.Contains("amount", ex.Fields!.Keys);
        Assert.Contains("consent", ex.Fields.Keys);
        Assert.Equal(ApplicationStatus.Draft, incomplete.Status);
    }

    [Fact]
    public void Only_a_draft_can_be_edited_or_submitted_again()
    {
        var app = TestData.InManualReview();
        var payload = new DraftPayload("equipment", TestData.BakeryForm(), [], 1, 1);
        Assert.Throws<DomainException>(() => app.SaveDraft(payload, TestData.Catalog, Later));
        Assert.Throws<DomainException>(() => app.Submit(TestData.Catalog, Later));
    }

    [Fact]
    public void Changing_product_drops_purpose_and_documents_that_do_not_fit()
    {
        var app = TestData.Draft();
        var documents = TestData.BakeryDocuments(); // invoice нет у экспресса
        app.SaveDraft(new DraftPayload("express", TestData.BakeryForm(), documents, 1, 1), TestData.Catalog, Later);
        Assert.Equal("express", app.Product);
        Assert.Equal("", app.Form.Purpose);
        Assert.DoesNotContain(app.Documents, d => d.Key == DocumentKey.Invoice);
        Assert.Contains(app.Documents, d => d.Key == DocumentKey.Statement);
    }

    [Fact]
    public void Analyst_request_for_documents_continues_the_same_application()
    {
        var app = TestData.InManualReview();
        var amount = app.Form.Amount;
        app.ApplyOutcome(new DecisionOutcome(DecisionKind.RequestDocuments, "Нужен договор аренды цеха", Documents: [DocumentKey.Lease]),
            "Аналитик", Rules, Later);
        Assert.Equal(ApplicationStatus.NeedDocs, app.Status);

        var missing = Assert.Throws<DomainException>(() => app.ProvideDocuments(new Dictionary<DocumentKey, ApplicationDocument>(), Later));
        Assert.Equal(DomainErrorKind.Validation, missing.Kind);

        var file = new ApplicationDocument { Id = Guid.NewGuid(), Name = "lease.pdf", Size = 10, MimeType = "application/pdf", UploadedAt = Later };
        app.ProvideDocuments(new Dictionary<DocumentKey, ApplicationDocument> { [DocumentKey.Lease] = file }, Later);

        Assert.Equal(ApplicationStatus.ManualReview, app.Status);
        Assert.Equal(amount, app.Form.Amount);
        Assert.Null(app.DocumentRequest);
        Assert.Equal(AttachmentOrigin.Requested, app.Documents.Single(d => d.Key == DocumentKey.Lease).Origin);
    }

    [Fact]
    public void System_request_for_documents_returns_to_completeness()
    {
        var app = TestData.Draft();
        app.Submit(TestData.Catalog, Later);
        app.Advance(ApplicationStatus.Completeness, LoanApplication.SystemActor, "Проверка полноты", Later);
        // система запрашивает недостающий документ из статуса «Проверка полноты» — через общий метод нельзя,
        // это шаг пайплайна: проверяем только возврат
        app.Advance(ApplicationStatus.NeedDocs, LoanApplication.SystemActor, "Не хватает документов", Later);
        Assert.True(StatusMachine.CanMove(ApplicationStatus.NeedDocs, ApplicationStatus.Completeness));
    }

    [Fact]
    public void Counter_offer_can_be_accepted_or_declined_but_not_twice()
    {
        var accepted = TestData.InManualReview();
        accepted.ApplyOutcome(new DecisionOutcome(DecisionKind.CounterOffer, "Меньше сумма, длиннее срок", 3_700_000, 48, OfferReason.Dti),
            "Аналитик", Rules, Later);
        Assert.Equal(7, (accepted.Offer!.ValidUntil - Later).TotalDays);
        accepted.RespondToOffer(OfferAnswer.Accept, Later);
        Assert.Equal(ApplicationStatus.Signing, accepted.Status);
        Assert.Throws<DomainException>(() => accepted.RespondToOffer(OfferAnswer.Decline, Later));

        var declined = TestData.InManualReview();
        declined.ApplyOutcome(new DecisionOutcome(DecisionKind.CounterOffer, "Меньше сумма, длиннее срок", 3_700_000, 48, OfferReason.Dti),
            "Аналитик", Rules, Later);
        declined.RespondToOffer(OfferAnswer.Decline, Later);
        Assert.Equal(ApplicationStatus.Closed, declined.Status);
    }

    [Fact]
    public void Expired_offer_cannot_be_answered()
    {
        var app = TestData.InManualReview();
        app.ApplyOutcome(new DecisionOutcome(DecisionKind.Approve, "Одобрено без изменений"), "Аналитик", Rules, Later);
        var ex = Assert.Throws<DomainException>(() => app.RespondToOffer(OfferAnswer.Accept, Later.AddDays(8)));
        Assert.Equal(DomainErrorKind.OfferExpired, ex.Kind);
    }

    [Fact]
    public void Decision_is_possible_only_once()
    {
        var app = TestData.InManualReview();
        app.ApplyOutcome(new DecisionOutcome(DecisionKind.Decline, "Нагрузка выше допустимой", DeclineReasons: [DeclineReason.Dti]),
            "Аналитик", Rules, Later);
        Assert.Equal(ApplicationStatus.Declined, app.Status);
        Assert.Throws<DomainException>(() =>
            app.ApplyOutcome(new DecisionOutcome(DecisionKind.Approve, "Передумали"), "Аналитик", Rules, Later));
    }

    [Fact]
    public void Signing_leads_to_simulated_issue()
    {
        var app = TestData.InManualReview();
        app.ApplyOutcome(new DecisionOutcome(DecisionKind.Approve, "Одобрено без изменений"), "Аналитик", Rules, Later);
        app.RespondToOffer(OfferAnswer.Accept, Later);
        app.SignAndIssue(Later);
        Assert.Equal(ApplicationStatus.Issued, app.Status);
        Assert.Contains("имитация", app.History.Last().Text);
    }

    [Fact]
    public void Version_grows_with_every_change_but_not_with_ai_draft()
    {
        var app = TestData.InManualReview();
        var before = app.Version;
        app.SetAiDraft(new AiDraft { Source = "rules", Recommendation = DecisionKind.Approve, CreatedAt = Later });
        Assert.Equal(before, app.Version);
        app.ApplyOutcome(new DecisionOutcome(DecisionKind.Approve, "Одобрено без изменений"), "Аналитик", Rules, Later);
        Assert.Equal(before + 1, app.Version);
    }

    [Fact]
    public void Ai_draft_is_only_for_manual_review() =>
        Assert.Throws<DomainException>(() => TestData.Draft().SetAiDraft(new AiDraft()));

    [Fact]
    public void Validation_of_analyst_decisions_follows_the_handoff()
    {
        var form = TestData.BakeryForm();
        var p = TestData.Equipment;
        string[] Keys(DecisionOutcome o) => ApplicationValidator.ValidateDecision(form, p, o).Keys.Order().ToArray();

        Assert.Equal(["amount", "comment", "reason"],
            Keys(new DecisionOutcome(DecisionKind.CounterOffer, "коротко", 5_000_000, 48)));
        Assert.Equal(["amount", "term"],
            Keys(new DecisionOutcome(DecisionKind.CounterOffer, "Достаточно длинный комментарий для клиента", 100_000, 100, OfferReason.Dti)));
        Assert.Equal(["comment", "documents"], Keys(new DecisionOutcome(DecisionKind.RequestDocuments, "мало", Documents: [])));
        Assert.Equal(["documents"], Keys(new DecisionOutcome(DecisionKind.RequestDocuments, "Нужен документ для проверки", Documents: [DocumentKey.Invoice])));
        Assert.Equal(["comment", "reasons"], Keys(new DecisionOutcome(DecisionKind.Decline, "нет", DeclineReasons: [])));
        Assert.Empty(Keys(new DecisionOutcome(DecisionKind.Approve, "Одобрено без изменений")));
    }

    [Fact]
    public void Submission_validation_matches_frontend_rules()
    {
        var form = TestData.BakeryForm();
        form = form with { Phone = "+7 916", Inn = "123", Expenses = null, Revenue = 0 };
        var errors = ApplicationValidator.ValidateSubmission(form, TestData.Equipment);
        Assert.Equal(["expenses", "inn", "phone", "revenue"], errors.Keys.Order());
        // 0 допустим для расходов, долга и платежей — но не для выручки
        form = TestData.BakeryForm();
        form = form with { Expenses = 0, Debt = 0, Payments = 0 };
        Assert.Empty(ApplicationValidator.ValidateSubmission(form, TestData.Equipment));
    }
}
