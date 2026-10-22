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
        return api;
    }
}
