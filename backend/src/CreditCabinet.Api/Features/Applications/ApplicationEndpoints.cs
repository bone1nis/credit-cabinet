using CreditCabinet.Api.Common;
using CreditCabinet.Api.Features.Applications.Assistance;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Applications.Mapping;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Features.Auth;
using CreditCabinet.Api.Infrastructure.Background;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Decisioning;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Applications;

public static class ApplicationEndpoints
{
    public static RouteGroupBuilder MapApplicationEndpoints(this RouteGroupBuilder api)
    {
        // Идентификаторы генерирует сервер, в том числе на HTTP-стенде без browser crypto.
        api.MapPost("/operations", () => Results.Ok(new IdResponse(Guid.NewGuid())))
            .RequireAuthorization(AuthPolicies.Any);
        api.MapPost("/client/application-identity", () => Results.Ok(new IdResponse(Guid.NewGuid())))
            .RequireAuthorization(AuthPolicies.Client);

        api.MapGet("/client/applications", async (System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok((await apps.ListForClientAsync(user.UserId(), ct)).Select(a => ApplicationMapper.ToDto(a, user.UserId()))))
            .RequireAuthorization(AuthPolicies.Client);

        api.MapGet("/bank/applications", async (System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok((await apps.ListForBankAsync(ct)).Select(a => ApplicationMapper.ToDto(a, user.UserId()))))
            .RequireAuthorization(AuthPolicies.Analyst);

        api.MapGet("/applications/{id:guid}", async (Guid id, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps,
            LoanCatalog catalog, IOptions<DecisionRules> decisionRules, TimeProvider clock, CancellationToken ct) =>
        {
            var app = await apps.GetAsync(id, user, ct);
            var now = clock.GetUtcNow().UtcDateTime;
            var product = catalog.Require(app.Product);
            return Results.Ok(ApplicationMapper.ToDto(app, user.UserId(),
                NavigatorMapper.Project(app, product, decisionRules.Value, now),
                ApplicationMapper.ToDto(ApplicationFacts.Quote(app, product, decisionRules.Value, now))));
        })
            .RequireAuthorization(AuthPolicies.Any);

        api.MapPut("/applications/{id:guid}/draft", async (
            Guid id, DraftRequest body, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.SaveDraftAsync(id, user, ApplicationMapper.ToCommand(body), CommandMeta.From(request), ct), user.UserId())))
            .RequireAuthorization(AuthPolicies.Client);

        api.MapPost("/applications/{id:guid}/submit", async (
            Guid id, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.SubmitAsync(id, user, CommandMeta.From(request), ct), user.UserId())))
            .RequireAuthorization(AuthPolicies.Client);

        api.MapPost("/applications/{id:guid}/documents", async (
            Guid id, ProvideDocumentsRequest body, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.ProvideDocumentsAsync(id, user, ApplicationMapper.ToCommand(body), CommandMeta.From(request), ct), user.UserId())))
            .RequireAuthorization(AuthPolicies.Client);

        api.MapPost("/applications/{id:guid}/offer-response", async (
            Guid id, OfferResponseRequest body, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.RespondToOfferAsync(id, user, body.Response, CommandMeta.From(request), ct), user.UserId())))
            .RequireAuthorization(AuthPolicies.Client);

        api.MapPost("/applications/{id:guid}/navigator-response", async (
            Guid id, NavigatorResponseRequest body, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.NavigatorResponseAsync(id, user, ApplicationMapper.ToCommand(body), CommandMeta.From(request), ct), user.UserId())))
            .RequireAuthorization(AuthPolicies.Client);

        api.MapPost("/applications/{id:guid}/sign", async (
            Guid id, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.SignAsync(id, user, CommandMeta.From(request), ct), user.UserId())))
            .RequireAuthorization(AuthPolicies.Client);

        api.MapPost("/applications/{id:guid}/decision", async (
            Guid id, DecisionRequest body, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.DecideAsync(id, user, ApplicationMapper.ToCommand(body), CommandMeta.From(request), ct), user.UserId())))
            .RequireAuthorization(AuthPolicies.Analyst);

        // Черновик решения для аналитика: строит ИИ (или правила, если ИИ недоступен). Версию заявки не меняет.
        api.MapPost("/applications/{id:guid}/ai-draft", async (
            Guid id, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, BackgroundJobs jobs, CancellationToken ct) =>
        {
            var app = await apps.GetAsync(id, user, ct);
            if (app.Status != ApplicationStatus.ManualReview)
                throw DomainException.InvalidStatus("Черновик решения нужен только для заявки в ручной проверке.");
            if (!await jobs.TryPrepareAsync(app, ct))
                throw new MlUnavailableException("Не удалось подготовить черновик решения.");
            return Results.Ok(ApplicationMapper.ToDto(app, user.UserId()));
        }).RequireAuthorization(AuthPolicies.Analyst);

        api.MapPost("/applications/{id:guid}/what-if", async (
            Guid id, WhatIfRequest body, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, InsightsService insights, CancellationToken ct) =>
            Results.Ok(InsightsMapper.ToDto(await insights.WhatIfAsync(await apps.GetAsync(id, user, ct), ApplicationMapper.ToQuery(body), ct))))
            .RequireAuthorization(AuthPolicies.Any);

        api.MapGet("/applications/{id:guid}/advice", async (
            Guid id, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, InsightsService insights, CancellationToken ct) =>
            Results.Ok(InsightsMapper.ToDto(await insights.AdviceAsync(await apps.GetAsync(id, user, ct), ct))))
            .RequireAuthorization(AuthPolicies.Any);

        return api;
    }
}
