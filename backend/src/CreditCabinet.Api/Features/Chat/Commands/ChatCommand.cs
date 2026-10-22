using System.Text.Json;

namespace CreditCabinet.Api.Features.Chat.Commands;

public sealed record ChatTurn(string ContextId, string Question, string Intent);
public sealed record ChatCommand(string Question, string? ContextId, IReadOnlyList<ChatTurn> History,
    int? ExpectedVersion = null, JsonElement? FinancialData = null);
