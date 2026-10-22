using System.Security.Claims;
using CreditCabinet.Api.Common;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Features.Applications.Commands;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Features.Auth;
using CreditCabinet.Api.Features.Files;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Navigator;
using CreditCabinet.Domain.Operations;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Applications;

/// <summary>
/// Команды и запросы по заявкам: доступ по ролям, оптимистичная блокировка (If-Match), идемпотентность
/// (Idempotency-Key). Сами правила — в домене, этапы автоматической обработки — в пайплайне.
/// </summary>
public sealed class ApplicationService(
    AppDbContext db,
    LoanCatalog catalog,
    IOptions<DecisionRules> rules,
    ApplicationPipeline pipeline,
    FileService files,
    TimeProvider clock)
{
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    private IQueryable<LoanApplication> Query() => db.Applications.Include(a => a.History);

    // ---------- Запросы ----------

    public Task<List<LoanApplication>> ListForClientAsync(Guid userId, CancellationToken ct) =>
        Query().Where(a => a.OwnerUserId == userId).OrderByDescending(a => a.UpdatedAt).ToListAsync(ct);

    /// <summary>Очередь банка: все заявки, кроме черновиков (их банк не видит).</summary>
    public Task<List<LoanApplication>> ListForBankAsync(CancellationToken ct) =>
        Query().Where(a => a.Status != ApplicationStatus.Draft).OrderByDescending(a => a.UpdatedAt).ToListAsync(ct);

    public async Task<LoanApplication> GetAsync(Guid id, ClaimsPrincipal user, CancellationToken ct) =>
        await FindForAsync(id, user, ct) ?? throw DomainException.NotFound("Заявка не найдена.");

    /// <summary>Новый read-only снимок для проверки актуальности длительного ответа помощника.</summary>
    public async Task<LoanApplication> GetSnapshotAsync(Guid id, ClaimsPrincipal user, CancellationToken ct) =>
        await FindForAsync(id, user, ct, tracking: false) ?? throw DomainException.NotFound("Заявка не найдена.");

    /// <summary>Клиент видит только свои заявки, аналитик — любые, кроме черновиков. Чужая заявка выглядит как «не найдена».</summary>
    private async Task<LoanApplication?> FindForAsync(Guid id, ClaimsPrincipal user, CancellationToken ct, bool tracking = true)
    {
        var query = Query();
        var app = await (tracking ? query : query.AsNoTracking()).FirstOrDefaultAsync(a => a.Id == id, ct);
        if (app is null) return null;
        if (user.IsAnalyst()) return app.Status == ApplicationStatus.Draft ? null : app;
        return app.OwnerUserId == user.UserId() ? app : null;
    }

    // ---------- Команды клиента ----------

    public async Task<LoanApplication> SaveDraftAsync(
        Guid id, ClaimsPrincipal user, SaveDraftCommand command, CommandMeta meta, CancellationToken ct)
    {
        var userId = user.UserId();
        var documents = await files.ResolveAsync(userId, command.Attachments, ct);
        var payload = new DraftPayload(command.Product, command.Form, documents, command.Step, command.MaxStep);

        var existing = await Query().FirstOrDefaultAsync(a => a.Id == id, ct);
        if (existing is not null && existing.OwnerUserId != userId) throw DomainException.NotFound("Заявка не найдена.");

        if (existing is null)
        {
            // Первое сохранение создаёт черновик под id из адреса. Frontend получает его у API.
            // ID не даёт прав доступа: владелец определяется по JWT, существующий проверен выше.
            if (meta.ExpectedVersion is not (null or 0))
                throw new DomainException(DomainErrorKind.NotFound, "Заявка не найдена.");
            var product = catalog.Require(command.Product);
            var now = Now;
            for (var attempt = 1; ; attempt++)
            {
                var (seq, number) = await ApplicationNumbers.NextAsync(db, now, ct);
                var app = LoanApplication.CreateDraft(id, seq, number, userId, product, null, now);
                app.SaveDraft(payload, catalog, now);
                db.Applications.Add(app);
                try
                {
                    return await CommitAsync(app, userId, meta, ct) ?? app;
                }
                catch (DbUpdateException) when (attempt < 4)
                {
                    // Параллельное создание заняло тот же порядковый номер (уникальный индекс): берём следующий.
                    db.ChangeTracker.Clear();
                }
            }
        }

        return await RunAsync(id, user, analyst: false, meta, app => app.SaveDraft(payload, catalog, Now), ct);
    }

    public Task<LoanApplication> SubmitAsync(Guid id, ClaimsPrincipal user, CommandMeta meta, CancellationToken ct) =>
        RunAsync(id, user, analyst: false, meta, app => app.Submit(catalog, Now), ct,
            after: app => pipeline.RunAsync(app, ct));

    public async Task<LoanApplication> ProvideDocumentsAsync(
        Guid id, ClaimsPrincipal user, ProvideDocumentsCommand command, CommandMeta meta, CancellationToken ct)
    {
        var resolved = await files.ResolveAsync(user.UserId(), command.Attachments, ct);
        var byKey = resolved.ToDictionary(d => d.Key);
        return await RunAsync(id, user, analyst: false, meta, app => app.ProvideDocuments(byKey, Now), ct,
            after: app => pipeline.RunAsync(app, ct)); // если заявка вернулась на «Проверку полноты» — идём дальше
    }

    public Task<LoanApplication> RespondToOfferAsync(
        Guid id, ClaimsPrincipal user, OfferAnswer answer, CommandMeta meta, CancellationToken ct) =>
        RunAsync(id, user, analyst: false, meta, app => app.RespondToOffer(answer, Now), ct);

    /// <summary>
    /// Ответ клиента на проверенные варианты. Принимает только revision/candidateId: параметры кандидата берёт сервер.
    /// Не меняет анкету, статус и оффер; устаревший результат — 409 navigator_stale.
    /// </summary>
    public Task<LoanApplication> NavigatorResponseAsync(
        Guid id, ClaimsPrincipal user, NavigatorResponseCommand command, CommandMeta meta, CancellationToken ct) =>
        RunAsync(id, user, analyst: false, meta, app =>
        {
            var now = Now;
            var navigator = NavigatorEvaluation.Evaluate(app, catalog.Require(app.Product), rules.Value, now)
                ?? throw DomainException.Validation("revision", "Результат проверки ещё не готов.");
            if (!navigator.Current || navigator.Revision != command.Revision)
                throw new ApiException(StatusCodes.Status409Conflict, "navigator_stale", "Результат проверки изменился. Обновите страницу и выберите снова.");
            var comment = command.Comment?.Trim();
            if (comment is { Length: > 500 }) throw DomainException.Validation("comment", "Комментарий — не длиннее 500 символов.");
            var response = new NavigatorResponse { Id = Guid.NewGuid(), At = now, Revision = navigator.Revision, Kind = command.Kind, Comment = string.IsNullOrEmpty(comment) ? null : comment };
            string text;
            switch (command.Kind)
            {
                case "select":
                    var candidate = navigator.Candidates.FirstOrDefault(c => c.CandidateId == command.CandidateId)
                        ?? throw DomainException.Validation("candidateId", "Такого проверенного варианта нет. Обновите страницу.");
                    response = response with { CandidateId = candidate.CandidateId, Amount = candidate.Amount, Term = candidate.Term };
                    text = $"Клиент выбрал вариант: {ApplicationValidator.Rub(candidate.Amount)} на {candidate.Term} мес. Это запрос рассмотрения, не принятие оффера";
                    break;
                case "not_suitable":
                    var reasons = new Dictionary<string, string>
                    {
                        ["need_full_amount"] = "нужна вся сумма", ["payment_too_high"] = "слишком большой платёж",
                        ["too_expensive"] = "слишком дорого", ["other"] = "другое",
                    };
                    if (command.Reason is null || !reasons.TryGetValue(command.Reason, out var reasonText))
                        throw DomainException.Validation("reason", "Выберите причину.");
                    response = response with { Reason = command.Reason };
                    text = $"Клиент сообщил, что проверенные варианты не подходят: {reasonText}";
                    break;
                default:
                    throw DomainException.Validation("kind", "Допустимые действия: select, not_suitable.");
            }
            app.RecordNavigatorResponse(response, text, now);
        }, ct);

    public Task<LoanApplication> SignAsync(Guid id, ClaimsPrincipal user, CommandMeta meta, CancellationToken ct) =>
        RunAsync(id, user, analyst: false, meta, app => app.SignAndIssue(Now), ct);

    // ---------- Команды сотрудника банка ----------

    public Task<LoanApplication> DecideAsync(
        Guid id, ClaimsPrincipal user, DecideCommand command, CommandMeta meta, CancellationToken ct) =>
        RunAsync(id, user, analyst: true, meta, app =>
        {
            var outcome = new DecisionOutcome(
                command.Kind, command.Comment ?? "", command.Amount, command.Term, command.Reason, command.Documents, command.Reasons);
            var now = Now;
            var errors = DecisionValidation.Validate(app, catalog.Require(app.Product), outcome, rules.Value, now);
            if (errors.Count > 0) throw DomainException.Validation(errors);
            app.ApplyOutcome(outcome, ActorOf(user), rules.Value, now, ApplicationFacts.Quote(app, catalog.Require(app.Product), rules.Value, now));
        }, ct);

    public static string ActorOf(ClaimsPrincipal user) => user.FindFirstValue("actor") ?? user.Identity?.Name ?? "Сотрудник банка";

    // ---------- Общий каркас команды ----------

    private async Task<LoanApplication> RunAsync(
        Guid id, ClaimsPrincipal user, bool analyst, CommandMeta meta, Action<LoanApplication> action,
        CancellationToken ct, Func<LoanApplication, Task>? after = null)
    {
        var userId = user.UserId();
        if (analyst && !user.IsAnalyst()) throw new DomainException(DomainErrorKind.Forbidden, "Действие доступно сотруднику банка.");
        var app = await FindForAsync(id, user, ct) ?? throw DomainException.NotFound("Заявка не найдена.");

        // Повтор уже выполненной команды (двойной клик, повтор после обрыва) — возвращаем текущее состояние.
        if (meta.OperationId is { Length: > 0 } key
            && await db.Operations.AnyAsync(o => o.UserId == userId && o.Key == key && o.ApplicationId == id, ct))
            return app;

        EnsureVersion(app, meta);
        action(app);
        if (await CommitAsync(app, userId, meta, ct) is { } replay) return replay;

        if (after is not null)
        {
            try
            {
                await after(app);
            }
            catch (DbUpdateConcurrencyException)
            {
                // Параллельно заявку продвинул фоновый обработчик — отдаём актуальное состояние.
                db.ChangeTracker.Clear();
                app = await Query().FirstAsync(a => a.Id == id, ct);
            }
        }
        return app;
    }

    private static void EnsureVersion(LoanApplication app, CommandMeta meta)
    {
        if (meta.ExpectedVersion is null) throw ApiException.PreconditionRequired("If-Match");
        if (meta.ExpectedVersion != app.Version)
            throw new DomainException(DomainErrorKind.VersionConflict,
                "Заявка изменилась в другой вкладке. Данные обновлены — повторите действие.");
    }

    /// <summary>Сохраняет изменение и запись журнала операций. Если параллельный повтор успел раньше — возвращает его результат.</summary>
    private async Task<LoanApplication?> CommitAsync(LoanApplication app, Guid userId, CommandMeta meta, CancellationToken ct)
    {
        if (meta.ExpectedVersion is null) throw ApiException.PreconditionRequired("If-Match");
        if (meta.OperationId is { Length: > 0 } key)
        {
            db.Operations.Add(new OperationRecord
            {
                UserId = userId, Key = key, ApplicationId = app.Id, ResultVersion = app.Version, CreatedAt = Now,
            });
        }
        try
        {
            await db.SaveChangesAsync(ct);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new DomainException(DomainErrorKind.VersionConflict,
                "Заявка изменилась в другой вкладке. Данные обновлены — повторите действие.");
        }
        catch (DbUpdateException) when (meta.OperationId is { Length: > 0 })
        {
            db.ChangeTracker.Clear();
            var key2 = meta.OperationId!;
            if (await db.Operations.AnyAsync(o => o.UserId == userId && o.Key == key2 && o.ApplicationId == app.Id, ct))
                return await Query().FirstAsync(a => a.Id == app.Id, ct);
            throw;
        }
    }
}
