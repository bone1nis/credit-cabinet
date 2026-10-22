using System.Text.Json;
using System.Text.Json.Serialization;

namespace CreditCabinet.Api.Features.Chat.Dtos;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ChatTurnDto(string ContextId, string Question, string Intent);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ApplicationChatRequestDto(string Question, int ExpectedVersion, string? ContextId = null,
    IReadOnlyList<ChatTurnDto>? History = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CashflowChatRequestDto(string Question, JsonElement FinancialData, string? ContextId = null,
    IReadOnlyList<ChatTurnDto>? History = null);

public sealed record ChatCitationDto(string Path, JsonElement Value);
public sealed record ChatResponseDto(string ContextId, string Mode, string? Model, string? FallbackReason,
    string Intent, string? ModelIntent, string Answer, IReadOnlyList<ChatCitationDto> Citations,
    IReadOnlyList<string> SuggestedQuestions, bool RequiresHuman, IReadOnlyList<string> Warnings);
