using System.Text.Json;
using CreditCabinet.Api.Features.Cashflow;
using CreditCabinet.Api.Features.Cashflow.Dtos;
using CreditCabinet.Api.Features.Chat.Commands;
using CreditCabinet.Api.Features.Chat.Dtos;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Api.Features.Chat;

public static class ChatMapper
{
    public static readonly string[] Intents = ["overview", "why", "cash_gap", "payment", "signals", "compare",
        "next_steps", "data_quality", "change_terms", "unsupported"];

    public static ChatCommand ToCommand(ApplicationChatRequestDto dto)
    {
        if (dto.ExpectedVersion < 1) throw DomainException.Validation("expectedVersion", "Обновите заявку перед вопросом.");
        return Build(dto.Question, dto.ContextId, dto.History) with { ExpectedVersion = dto.ExpectedVersion };
    }

    public static ChatCommand ToCommand(CashflowChatRequestDto dto) => Build(dto.Question, dto.ContextId, dto.History)
        with { FinancialData = CashflowMapper.ToCommand(new CashflowRequestDto(dto.FinancialData)).FinancialData };

    private static ChatCommand Build(string? question, string? contextId, IReadOnlyList<ChatTurnDto>? history)
    {
        if (string.IsNullOrWhiteSpace(question) || question.Length > 2000)
            throw DomainException.Validation("question", "Введите вопрос длиной до 2000 символов.");
        if (contextId is { Length: 0 or > 80 } || history is { Count: > 4 })
            throw DomainException.Validation("history", "История устарела или слишком длинная. Начните новый диалог.");
        var turns = new List<ChatTurn>();
        foreach (var turn in history ?? [])
        {
            if (turn is null || string.IsNullOrWhiteSpace(turn.Question) || turn.Question.Length > 2000
                || turn.ContextId is not { Length: > 0 and <= 80 } || !Intents.Contains(turn.Intent))
                throw DomainException.Validation("history", "Некорректная история диалога.");
            turns.Add(new(turn.ContextId, turn.Question, turn.Intent));
        }
        return new(question.Trim(), contextId, turns);
    }

    public static ChatResponseDto ToDto(ChatResult result)
    {
        var root = result.Response;
        static string? Nullable(JsonElement root, string key) => root.GetProperty(key).GetString();
        return new(root.GetProperty("context_id").GetString()!, root.GetProperty("mode").GetString()!,
            Nullable(root, "model"), Nullable(root, "fallback_reason"), root.GetProperty("intent").GetString()!,
            Nullable(root, "model_intent"), root.GetProperty("answer").GetString()!,
            root.GetProperty("citations").EnumerateArray().Select(c => new ChatCitationDto(c.GetProperty("path").GetString()!, c.GetProperty("value").Clone())).ToArray(),
            root.GetProperty("suggested_questions").EnumerateArray().Select(c => c.GetString()!).ToArray(),
            root.GetProperty("requires_human").GetBoolean(), root.GetProperty("warnings").EnumerateArray().Select(c => c.GetString()!).ToArray());
    }
}

public sealed record ChatResult(JsonElement Response);
