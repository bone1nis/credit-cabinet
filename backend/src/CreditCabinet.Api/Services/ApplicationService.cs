using System.Security.Claims;
using CreditCabinet.Api.Auth;
using CreditCabinet.Api.Contracts;
using CreditCabinet.Api.Data;
using CreditCabinet.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Services;

/// <param name="ExpectedVersion">Заголовок If-Match: версия, на которой основано действие.</param>
/// <param name="OperationId">Заголовок Idempotency-Key: повтор с тем же ключом не создаёт дубликатов.</param>
public sealed record CommandMeta(int? ExpectedVersion, string? OperationId);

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

    /// <summary>Клиент видит только свои заявки, аналитик — любые, кроме черновиков. Чужая заявка выглядит как «не найдена».</summary>
    private async Task<LoanApplication?> FindForAsync(Guid id, ClaimsPrincipal user, CancellationToken ct)
    {
        var app = await Query().FirstOrDefaultAsync(a => a.Id == id, ct);
        if (app is null) return null;
        if (user.IsAnalyst()) return app.Status == ApplicationStatus.Draft ? null : app;
        return app.OwnerUserId == user.UserId() ? app : null;
    }

    // ---------- Команды клиента ----------

    public async Task<LoanApplication> SaveDraftAsync(
        Guid id, ClaimsPrincipal user, DraftRequest request, CommandMeta meta, CancellationToken ct)
    {
        var userId = user.UserId();
        var documents = await files.ResolveAsync(userId, ApplicationMapper.ParseDocumentKeys(request.Documents), ct);
        var payload = new DraftPayload(request.Product, ApplicationMapper.ToDomain(request.Form), documents, request.Step, request.MaxStep);

        var existing = await Query().FirstOrDefaultAsync(a => a.Id == id, ct);
        if (existing is not null && existing.OwnerUserId != userId) throw DomainException.NotFound("Заявка не найдена.");

        if (existing is null)
        {
            // Первое сохранение создаёт черновик под id из адреса. Frontend получает его у API.
            // ID не даёт прав доступа: владелец определяется по JWT, существующий проверен выше.
            if (meta.ExpectedVersion is not (null or 0))
                throw new DomainException(DomainErrorKind.NotFound, "Заявка не найдена.");
            var product = catalog.Require(request.Product);
            var now = Now;
            var (seq, number) = await ApplicationNumbers.NextAsync(db, now, ct);
            var app = LoanApplication.CreateDraft(id, seq, number, userId, product, null, now);
            app.SaveDraft(payload, catalog, now);
            db.Applications.Add(app);
            return await CommitAsync(app, userId, meta, ct) ?? app;
        }

        return await RunAsync(id, user, analyst: false, meta, app => app.SaveDraft(payload, catalog, Now), ct);
    }

    public Task<LoanApplication> SubmitAsync(Guid id, ClaimsPrincipal user, CommandMeta meta, CancellationToken ct) =>
        RunAsync(id, user, analyst: false, meta, app => app.Submit(catalog, Now), ct,
            after: app => pipeline.RunAsync(app, ct));

    public async Task<LoanApplication> ProvideDocumentsAsync(
        Guid id, ClaimsPrincipal user, ProvideDocumentsRequest request, CommandMeta meta, CancellationToken ct)
    {
        var parsed = ApplicationMapper.ParseDocumentKeys(request.Documents);
        var resolved = await files.ResolveAsync(user.UserId(), parsed, ct);
        var byKey = resolved.ToDictionary(d => d.Key);
        return await RunAsync(id, user, analyst: false, meta, app => app.ProvideDocuments(byKey, Now), ct,
            after: app => pipeline.RunAsync(app, ct)); // если заявка вернулась на «Проверку полноты» — идём дальше
    }

    public Task<LoanApplication> RespondToOfferAsync(
        Guid id, ClaimsPrincipal user, OfferAnswer answer, CommandMeta meta, CancellationToken ct) =>
        RunAsync(id, user, analyst: false, meta, app => app.RespondToOffer(answer, Now), ct);

    public Task<LoanApplication> SignAsync(Guid id, ClaimsPrincipal user, CommandMeta meta, CancellationToken ct) =>
        RunAsync(id, user, analyst: false, meta, app => app.SignAndIssue(Now), ct);

    // ---------- Команды сотрудника банка ----------

    public Task<LoanApplication> DecideAsync(
        Guid id, ClaimsPrincipal user, DecisionRequest request, CommandMeta meta, CancellationToken ct) =>
        RunAsync(id, user, analyst: true, meta, app =>
        {
            var outcome = new DecisionOutcome(
                request.Kind, request.Comment ?? "", request.Amount, request.Term, request.Reason, request.Documents, request.Reasons);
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

public static class ApplicationNumbers
{
    /// <summary>Порядковый номер и номер для людей (КЗ-2026-10501). Уникальность дополнительно держит индекс БД.</summary>
    public static async Task<(int Seq, string Number)> NextAsync(AppDbContext db, DateTime now, CancellationToken ct)
    {
        var seq = (await db.Applications.MaxAsync(a => (int?)a.Seq, ct) ?? 0) + 1;
        return (seq, $"КЗ-{now.Year}-{10500 + seq}");
    }
}
