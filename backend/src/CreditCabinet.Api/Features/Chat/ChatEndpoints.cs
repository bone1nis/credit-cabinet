using System.Security.Claims;
using CreditCabinet.Api.Features.Auth;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Chat.Dtos;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Chat;

public static class ChatEndpoints
{
    public static RouteGroupBuilder MapChatEndpoints(this RouteGroupBuilder api)
    {
        // Включён ли помощник в конфигурации: интерфейс чата показывается только при enabled=true.
        api.MapGet("/assistant/status", (IOptions<ChatOptions> options) => Results.Ok(new { enabled = options.Value.Mode == "Http" }))
            .RequireAuthorization(AuthPolicies.Any);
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
