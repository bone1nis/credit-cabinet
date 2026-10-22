using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Auth;
using CreditCabinet.Api.Features.Catalog.Dtos;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Integrations.Recommendation;
using CreditCabinet.Api.Integrations.Registry;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Decisioning;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Catalog;

public static class CatalogEndpoints
{
    public static RouteGroupBuilder MapCatalogEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/products", (LoanCatalog catalog, List<LoanProductOptions> options) =>
                Results.Ok(catalog.All.Select(p =>
                {
                    var o = options.First(x => x.Id == p.Id);
                    return CatalogMapper.ToDto(p, o.ForText, o.Note);
                })))
            .RequireAuthorization(AuthPolicies.Any);

        api.MapGet("/credit-policy", (IOptions<DecisionRules> rules) =>
                Results.Ok(CatalogMapper.ToDto(rules.Value)))
            .RequireAuthorization(AuthPolicies.Any);

        api.MapGet("/companies/{inn}", async (string inn, IRegistryClient registry, CancellationToken ct) =>
        {
            var digits = ApplicationValidator.Digits(inn);
            if (digits.Length is not (10 or 12))
                throw DomainException.Validation("inn", "ИНН — 10 цифр для организации или 12 для ИП");
            var record = await registry.GetCompanyAsync(digits, ct)
                         ?? throw DomainException.NotFound("Компания с таким ИНН не найдена.");
            return Results.Ok(CatalogMapper.ToDto(record));
        }).RequireAuthorization(AuthPolicies.Client);

        api.MapPost("/recommend", async (RecommendRequest request, IProductRecommender recommender, LoanCatalog catalog, CancellationToken ct) =>
        {
            var text = (request.PurposeText ?? "").Trim();
            if (text.Length is < 3 or > 500) throw DomainException.Validation("purposeText", "Опишите цель в нескольких словах.");
            var r = await recommender.RecommendAsync(text, ct);
            if (catalog.Find(r.ProductCode) is null)
                throw new MlUnavailableException($"Сервис подбора вернул неизвестный продукт «{r.ProductCode}».");
            return Results.Ok(CatalogMapper.ToDto(r));
        }).RequireAuthorization(AuthPolicies.Client);

        return api;
    }
}
