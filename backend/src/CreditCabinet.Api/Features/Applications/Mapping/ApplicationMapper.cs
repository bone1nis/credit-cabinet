using CreditCabinet.Api.Features.Applications.Commands;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Files;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Pricing;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Features.Applications.Mapping;

public static class ApplicationMapper
{
    public static ApplicationDto ToDto(LoanApplication a, Guid viewerId, NavigatorDto? navigator = null, RateQuoteDto? pricing = null) => new(
        a.Id,
        a.Number,
        a.OwnerUserId == viewerId ? "client" : "other",
        a.Product,
        a.Status,
        a.Version,
        ToDto(a.Form),
        a.Documents.ToDictionary(d => Snake.Name(d.Key), ToDto),
        a.Step,
        a.MaxStep,
        a.CreatedAt,
        a.UpdatedAt,
        a.SubmittedAt,
        a.History.OrderBy(h => h.Id).Select(h => new HistoryEntryDto(h.At, h.Actor, h.From, h.To, h.Text)).ToList(),
        a.Offer is { } o ? new OfferDto(o.Amount, o.Term, o.Reason, o.Comment, o.ValidUntil, o.Rate,
            o.RateBasis?.Select(x => new RateAdjustmentDto(x.Code, x.Delta, x.Text)).ToList(), o.PricingVersion) : null,
        a.Decline is { } d ? new DeclineDto(d.Reasons, d.Comment) : null,
        a.DocumentRequest is { } r ? new DocumentRequestDto(r.Documents, r.Comment, r.RequestedAt) : null,
        a.Scoring is { } s ? ToDto(s) : null,
        a.Enrichment is { } e ? ToDto(e) : null,
        a.AiDraft is { } ai ? ToDto(ai) : null,
        a.Processing is { } p ? new ProcessingDto(p.Message, p.Attempts, p.NextAttemptAt) : null,
        a.DecisionTrace.Count > 0 ? a.DecisionTrace : null, navigator, pricing,
        a.Navigator is { Current: { } current } nav && nav.Responses.Any(r => r.Revision == current.Revision));

    public static ApplicationFormDto ToDto(ApplicationForm f) => new(
        f.Amount, f.Term, f.Purpose, f.What, f.Inn, f.Company is { } c ? ToDto(c) : null,
        f.ContactName, f.Position, f.Phone, f.Revenue, f.Expenses, f.Debt, f.Payments,
        f.FromStatement.ToDictionary(k => k, _ => true), f.Consent, f.PurchaseCost, f.OwnFunds);

    public static CompanyInfoDto ToDto(CompanyInfo c) =>
        new(c.Source, c.Name, c.Inn, c.Ogrn, c.Director, c.RegisteredAt, c.Okved, c.Address);

    public static AttachmentDto ToDto(ApplicationDocument d) =>
        new(d.Id, d.Name, d.Size, d.MimeType, d.UploadedAt, d.Origin, d.Demo);

    public static ScoringDto ToDto(ScoringSnapshot s) => new(
        s.Score, s.RiskLevel, s.ProbabilityOfDefault,
        s.Factors.Select(f => new ScoreFactorDto(f.Feature, f.Impact, f.Text)).ToList(), s.ModelVersion, s.IsStub, s.At);

    public static EnrichmentDto ToDto(EnrichmentSnapshot e) => new(
        e.Registry is { } r
            ? new RegistryDto(r.Inn, r.Name, r.Status, r.RegisteredAt, r.Director, r.Okved, r.OkvedName, r.Address, r.FnsRevenue12m)
            : null,
        e.CreditHistory is { } h
            ? new CreditHistoryDto(h.ActiveLoans, h.TotalDebt, h.MonthlyPayments, h.MaxOverdueDays12m, h.CurrentOverdueDays)
            : null,
        e.At, e.Source);

    public static AiDraftDto ToDto(AiDraft d) => new(
        d.Source, d.Model, d.Recommendation, d.Amount, d.Term, d.OfferReason, d.Documents, d.DeclineReasons,
        d.CommentForClient, d.Rationale, d.Risks, d.Verify, d.CreatedAt);

    public static RateQuoteDto ToDto(RateQuote q) => new(
        q.BaseRate, q.Rate, q.Adjustments.Select(x => new RateAdjustmentDto(x.Code, x.Delta, x.Text)).ToList(), q.PolicyVersion, q.Complete);

    // ---------- Входящие ----------

    public static ApplicationForm ToDomain(ApplicationFormDto f) => new()
    {
        Amount = f.Amount, Term = f.Term, Purpose = f.Purpose ?? "", What = f.What ?? "", Inn = f.Inn ?? "",
        Company = f.Company is { } c
            ? new CompanyInfo
            {
                Source = c.Source, Name = c.Name ?? "", Inn = c.Inn ?? "", Ogrn = c.Ogrn, Director = c.Director,
                RegisteredAt = c.RegisteredAt ?? "", Okved = c.Okved ?? "", Address = c.Address ?? "",
            }
            : null,
        ContactName = f.ContactName ?? "", Position = f.Position ?? "", Phone = f.Phone ?? "",
        Revenue = f.Revenue, Expenses = f.Expenses, Debt = f.Debt, Payments = f.Payments,
        FromStatement = (f.FromStatement ?? []).Where(kv => kv.Value && kv.Key is "revenue" or "expenses" or "payments")
            .Select(kv => kv.Key).ToList(),
        Consent = f.Consent, PurchaseCost = f.PurchaseCost, OwnFunds = f.OwnFunds,
    };

    public static SaveDraftCommand ToCommand(DraftRequest r) =>
        new(r.Product, ToDomain(r.Form), ParseAttachments(r.Documents), r.Step, r.MaxStep);

    public static ProvideDocumentsCommand ToCommand(ProvideDocumentsRequest r) => new(ParseAttachments(r.Documents));

    public static DecideCommand ToCommand(DecisionRequest r) =>
        new(r.Kind, r.Comment, r.Amount, r.Term, r.Reason, r.Documents, r.Reasons);

    public static NavigatorResponseCommand ToCommand(NavigatorResponseRequest r) =>
        new(r.Revision, r.Kind, r.CandidateId, r.Reason, r.Comment);

    public static WhatIfQuery ToQuery(WhatIfRequest r) => new(r.Amount, r.Term);

    /// <summary>Ключи документов приходят строками ("invoice"); неизвестный ключ — ошибка валидации.</summary>
    public static Dictionary<DocumentKey, FileAttachment> ParseAttachments(Dictionary<string, AttachmentDto>? documents)
    {
        var result = new Dictionary<DocumentKey, FileAttachment>();
        foreach (var (key, value) in documents ?? [])
        {
            if (!Snake.TryParse<DocumentKey>(key, out var parsed))
                throw DomainException.Validation("documents", $"Неизвестный тип документа «{key}»");
            result[parsed] = FileMapper.ToAttachment(value);
        }
        return result;
    }
}
