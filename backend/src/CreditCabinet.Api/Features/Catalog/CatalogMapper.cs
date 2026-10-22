using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Catalog.Dtos;
using CreditCabinet.Api.Integrations.Recommendation;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Features.Catalog;

public static class CatalogMapper
{
    public static ProductDto ToDto(LoanProduct p, string forText, string note) => new(
        p.Id, p.Name, forText, p.MinAmount, p.MaxAmount, p.MinTerm, p.MaxTerm, p.Rate,
        p.RequiredDocuments.ToList(), p.OptionalDocuments.ToList(), p.Purposes.ToList(), note);

    public static CreditPolicyDto ToDto(DecisionRules rules) => new(rules.MaxDebtLoad);

    /// <summary>Карточка компании из реестра в формате анкеты: дата — ДД.ММ.ГГГГ, ОКВЭД — с названием.</summary>
    public static CompanyInfoDto ToDto(RegistryRecord r) => new(
        CompanySource.Registry, r.Name, r.Inn, r.Ogrn, r.Director,
        ApplicationValidator.ParseDate(r.RegisteredAt)?.ToString("dd.MM.yyyy") ?? "",
        string.IsNullOrEmpty(r.OkvedName) ? r.Okved : $"{r.Okved} — {r.OkvedName}", r.Address);

    public static RecommendResponse ToDto(ProductRecommendation r) => new(r.ProductCode, r.Confidence, r.Reason, r.Source);
}
