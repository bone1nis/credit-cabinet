using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Tests.Support;

internal static class TestData
{
    public static readonly DateTime Now = new(2026, 10, 20, 10, 0, 0, DateTimeKind.Utc);

    public static LoanProduct Equipment { get; } = new(
        "equipment", "Кредит на оборудование", 300_000, 30_000_000, 12, 60, 0.19,
        [DocumentKey.Invoice, DocumentKey.Statement], [DocumentKey.Reports],
        ["Покупка нового оборудования", "Покупка оборудования с пробегом", "Модернизация и ремонт"]);

    public static LoanProduct Express { get; } = new(
        "express", "Экспресс-кредит", 100_000, 3_000_000, 6, 36, 0.23,
        [DocumentKey.Statement], [], ["Текущие расходы бизнеса", "Срочная закупка", "Другое"]);

    public static LoanCatalog Catalog { get; } = new([Equipment, Express]);

    /// <summary>ООО «Пекарня Восход» из docs/04 handoff.</summary>
    public static ApplicationForm BakeryForm() => new()
    {
        Amount = 4_500_000, Term = 36, Purpose = "Покупка нового оборудования",
        What = "Ротационная печь и тестомес для второго цеха", Inn = "7701234567",
        Company = new CompanyInfo
        {
            Source = CompanySource.Registry, Name = "ООО «Пекарня Восход»", Inn = "7701234567",
            RegisteredAt = "15.03.2021", Okved = "10.71", Address = "г. Москва, ул. Примерная, д. 1",
        },
        ContactName = "Соколова Анна Викторовна", Position = "Генеральный директор", Phone = "+7 916 555-23-41",
        Revenue = 18_000_000, Expenses = 12_600_000, Debt = 800_000, Payments = 45_000, Consent = true,
    };

    public static List<ApplicationDocument> BakeryDocuments() =>
    [
        new() { Key = DocumentKey.Invoice, Id = Guid.NewGuid(), Name = "kp.pdf", Size = 100, MimeType = "application/pdf", UploadedAt = Now },
        new() { Key = DocumentKey.Statement, Id = Guid.NewGuid(), Name = "stmt.pdf", Size = 100, MimeType = "application/pdf", UploadedAt = Now },
    ];

    public static LoanApplication Draft(ApplicationForm? form = null)
    {
        var app = LoanApplication.CreateDraft(Guid.NewGuid(), 1, "КЗ-2026-10482", Guid.NewGuid(), Equipment, null, Now);
        app.SaveDraft(new DraftPayload("equipment", form ?? BakeryForm(), BakeryDocuments(), 5, 5), Catalog, Now);
        return app;
    }

    public static LoanApplication InManualReview()
    {
        var app = Draft();
        app.Submit(Catalog, Now);
        app.Advance(ApplicationStatus.Completeness, LoanApplication.SystemActor, "Проверка полноты", Now);
        app.Advance(ApplicationStatus.Enrichment, LoanApplication.SystemActor, "Обогащение", Now);
        app.Advance(ApplicationStatus.Scoring, LoanApplication.SystemActor, "Оценка", Now);
        app.Advance(ApplicationStatus.Decision, LoanApplication.SystemActor, "Решение", Now);
        app.Advance(ApplicationStatus.ManualReview, LoanApplication.SystemActor, "Пограничная зона", Now);
        return app;
    }

    public static ScoringSnapshot Score(int score, params (string impact, string text)[] factors) => new()
    {
        Score = score, RiskLevel = score >= 75 ? RiskLevel.Low : RiskLevel.Medium, ProbabilityOfDefault = 0.05,
        ModelVersion = "test", At = Now,
        Factors = factors.Select(f => new ScoreFactor { Feature = "f", Impact = f.impact, Text = f.text }).ToList(),
    };

    public static void SetKnownFacts(LoanApplication app) => app.SetEnrichment(new EnrichmentSnapshot
    {
        Registry = new RegistryRecord { Status = CompanyStatus.Active, RegisteredAt = "2021-03-15" },
        CreditHistory = new CreditHistoryRecord(),
    });

    public static DecisionInput Input(int score, ApplicationForm? form = null, int ageMonths = 55, int overdue = 0,
        CompanyStatus status = CompanyStatus.Active, LoanProduct? product = null, ScoringSnapshot? scoring = null) =>
        new(product ?? Equipment, form ?? BakeryForm(), status, ageMonths, overdue, 0, scoring ?? Score(score));
}
