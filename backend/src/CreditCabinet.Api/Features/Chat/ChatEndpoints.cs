using System.Security.Claims;
using CreditCabinet.Api.Features.Auth;
using CreditCabinet.Api.Features.Chat.Dtos;

namespace CreditCabinet.Api.Features.Chat;

public static class ChatEndpoints
{
    public static RouteGroupBuilder MapChatEndpoints(this RouteGroupBuilder api)
    {
        api.MapPost("/assistant/cashflow", async (CashflowChatRequestDto body, ChatService service, CancellationToken ct) =>
            Results.Ok(ChatMapper.ToDto(await service.CashflowAsync(ChatMapper.ToCommand(body), ct))))
            .RequireAuthorization(AuthPolicies.Any);
        api.MapPost("/applications/{id:guid}/assistant/chat", async (Guid id, ClaimsPrincipal user, ApplicationChatRequestDto body,
            ChatService service, CancellationToken ct) =>
            Results.Ok(ChatMapper.ToDto(await service.ApplicationAsync(id, user, ChatMapper.ToCommand(body), ct))))
            .RequireAuthorization(AuthPolicies.Any);
        return api;
    }
}
