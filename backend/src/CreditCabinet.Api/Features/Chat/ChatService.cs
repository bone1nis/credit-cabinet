using System.Security.Claims;
using CreditCabinet.Api.Common;
using CreditCabinet.Api.Features.Applications;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Features.Cashflow;
using CreditCabinet.Api.Features.Cashflow.Commands;
using CreditCabinet.Api.Features.Chat.Commands;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Decisioning;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Chat;

public sealed class ChatService(ChatClient client, CashflowService cashflow, ApplicationService applications,
    LoanCatalog catalog, IOptions<DecisionRules> rules, TimeProvider clock)
{
    public async Task<ChatResult> CashflowAsync(ChatCommand command, CancellationToken ct)
    {
        var analysis = await cashflow.AnalyzeAsync(new CashflowCommand(command.FinancialData!.Value), ct);
        var context = ChatContext.Cashflow(analysis.Analysis, command.FinancialData);
        CheckContext(command, context);
        return await client.AnswerAsync(command, context, ct);
    }

    public async Task<ChatResult> ApplicationAsync(Guid id, ClaimsPrincipal user, ChatCommand command, CancellationToken ct)
    {
        var context = await CurrentAsync(id, user, command.ExpectedVersion!.Value, ct);
        CheckContext(command, context);
        var result = await client.AnswerAsync(command, context, ct);
        // The snapshot may have changed while the LLM was running. Do not publish an old answer.
        if ((await CurrentAsync(id, user, command.ExpectedVersion.Value, ct)).Id != context.Id) throw Stale();
        return result;
    }

    private async Task<ChatContext> CurrentAsync(Guid id, ClaimsPrincipal user, int version, CancellationToken ct)
    {
        var app = await applications.GetSnapshotAsync(id, user, ct);
        if (app.Version != version) throw Stale();
        var now = clock.GetUtcNow().UtcDateTime;
        return ChatContext.Application(app, NavigatorEvaluation.Evaluate(app, catalog.Require(app.Product), rules.Value, now), DateOnly.FromDateTime(now));
    }

    public static void CheckContext(ChatCommand command, ChatContext context)
    {
        if (command.ContextId is not null && command.ContextId != context.Id || command.History.Any(h => h.ContextId != context.Id)) throw Stale();
    }

    private static ApiException Stale() => new(409, "chat_context_stale", "Результаты изменились. Обновите страницу и начните новый диалог.");
}
