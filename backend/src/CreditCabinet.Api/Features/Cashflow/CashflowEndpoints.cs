using CreditCabinet.Api.Common;
using CreditCabinet.Api.Features.Auth;
using CreditCabinet.Api.Features.Cashflow.Dtos;
using Microsoft.AspNetCore.Mvc;

namespace CreditCabinet.Api.Features.Cashflow;

public static class CashflowEndpoints
{
    public static RouteGroupBuilder MapCashflowEndpoints(this RouteGroupBuilder api)
    {
        api.MapPost("/cashflow/analyze", async (CashflowRequestDto body, CashflowService service, CancellationToken ct) =>
                Results.Ok(CashflowMapper.ToDto(await service.AnalyzeAsync(CashflowMapper.ToCommand(body), ct))))
            .RequireAuthorization(AuthPolicies.Any)
            .WithMetadata(new RequestSizeLimitAttribute(8 * 1024 * 1024));
        // Стресс-тест по заявке клиента: вход собирает backend из выписки и анкеты. Сотруднику банка недоступен, ничего не сохраняет.
        api.MapPost("/applications/{id:guid}/cashflow", async (Guid id, ApplicationCashflowRequest body, System.Security.Claims.ClaimsPrincipal user,
                Applications.ApplicationService apps, ApplicationCashflowService service, CancellationToken ct) =>
                Results.Ok(await service.AnalyzeAsync(await apps.GetAsync(id, user, ct), body, user.UserId(), ct)))
            .RequireAuthorization(AuthPolicies.Client);
        return api;
    }
}
