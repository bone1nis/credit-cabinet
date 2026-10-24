using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Features.Applications.Assistance;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Features.Demo;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Decisioning;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Infrastructure.Background;

/// <summary>
/// Работа фонового обработчика одним проходом: повтор автоматических этапов после сбоя ML,
/// пересчёт устаревших снимков Навигатора, черновики ИИ для ручной проверки, симулятор аналитика. Вызывается воркером по таймеру и вручную (для демо и тестов).
/// </summary>
public sealed class BackgroundJobs(
    AppDbContext db,
    ApplicationPipeline pipeline,
    AiDraftService aiDrafts,
    AnalystSimulator simulator,
    IOptions<PipelineOptions> pipelineOptions,
    IOptions<SimulatorOptions> simulatorOptions,
    LoanCatalog catalog,
    IOptions<DecisionRules> rules,
    IScoringClient scoring,
    TimeProvider clock,
    ILogger<BackgroundJobs> log)
{
    private static readonly ApplicationStatus[] SystemStages =
    [
        ApplicationStatus.Submitted, ApplicationStatus.Completeness, ApplicationStatus.Enrichment,
        ApplicationStatus.Scoring, ApplicationStatus.Decision,
    ];

    // Статусы, в которых клиент или сотрудник видит карту решений.
    private static readonly ApplicationStatus[] NavigatorStatuses =
    [
        ApplicationStatus.ManualReview, ApplicationStatus.NeedDocs, ApplicationStatus.CounterOffer,
        ApplicationStatus.Approved, ApplicationStatus.Declined,
    ];

    private IQueryable<LoanApplication> Query() => db.Applications.Include(a => a.History);

    public async Task RunOnceAsync(CancellationToken ct)
    {
        await ResumePipelineAsync(ct);
        await RefreshNavigatorsAsync(ct);
        await PrepareDraftsAsync(force: false, ct);
        if (simulatorOptions.Value.Enabled) await RunSimulatorAsync(force: false, ct);
    }

    /// <summary>Заявки, застрявшие на автоматических этапах (сервис был недоступен), идут дальше.</summary>
    public async Task<int> ResumePipelineAsync(CancellationToken ct)
    {
        var ids = await db.Applications.Where(a => SystemStages.Contains(a.Status)).Select(a => a.Id).ToListAsync(ct);
        var resumed = 0;
        foreach (var id in ids)
        {
            try
            {
                var app = await Query().FirstAsync(a => a.Id == id, ct);
                var before = app.Status;
                await pipeline.RunAsync(app, ct, respectBackoff: true);
                if (app.Status != before) resumed++;
            }
            catch (DbUpdateConcurrencyException)
            {
                db.ChangeTracker.Clear(); // заявку изменили параллельно — вернёмся на следующем проходе
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                db.ChangeTracker.Clear();
                log.LogError(e, "Не удалось продолжить обработку заявки {Id}", id);
            }
        }
        return resumed;
    }

    /// <summary>
    /// Снимок Навигатора привязан к дате расчёта и документам: на следующий день или после возврата документов он устаревает,
    /// и карта решений пропадает. Пересчитываем такие снимки; если опубликованный результат не изменился, ревизия остаётся прежней
    /// (ответ клиента и id вариантов не теряются). Версию заявки не меняем: пересчёт не ломает If-Match клиента и сотрудника.
    /// Заявки без снимка (сид мимо конвейера) не трогаем.
    /// </summary>
    public async Task<int> RefreshNavigatorsAsync(CancellationToken ct)
    {
        var ids = await db.Applications.Where(a => NavigatorStatuses.Contains(a.Status) && a.Navigator != null)
            .Select(a => a.Id).ToListAsync(ct);
        var refreshed = 0;
        foreach (var id in ids)
        {
            try
            {
                var app = await db.Applications.FirstAsync(a => a.Id == id, ct);
                var now = clock.GetUtcNow().UtcDateTime;
                var product = catalog.Require(app.Product);
                if (NavigatorEvaluation.Evaluate(app, product, rules.Value, now) is not { Current: false }) continue;
                var previous = app.Navigator!.Current!;
                var fresh = await NavigatorEvaluation.CaptureWithCandidateChecksAsync(app, product, rules.Value, scoring, now, ct);
                // Сбой ML не заменяет полную проверку вариантов неполной (она держалась бы до конца дня): повторим на следующем проходе.
                if (previous.CandidateRiskState == "complete" && fresh.CandidateRiskState == "incomplete") continue;
                app.SetNavigator(NavigatorEvaluation.SamePublishedResult(previous, fresh) ? fresh with { Revision = previous.Revision } : fresh);
                await db.SaveChangesAsync(ct);
                refreshed++;
            }
            catch (DbUpdateConcurrencyException)
            {
                db.ChangeTracker.Clear(); // заявку изменили параллельно — вернёмся на следующем проходе
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                db.ChangeTracker.Clear();
                log.LogError(e, "Не удалось пересчитать проверку вариантов для заявки {Id}", id);
            }
        }
        return refreshed;
    }

    /// <summary>Готовит черновик решения для заявок в ручной проверке (ИИ первым, затем человек).</summary>
    public async Task<int> PrepareDraftsAsync(bool force, CancellationToken ct)
    {
        var max = pipelineOptions.Value.AiDraftMaxAttempts;
        var ids = await db.Applications
            .Where(a => a.Status == ApplicationStatus.ManualReview && a.AiDraft == null && (force || a.AiDraftAttempts < max))
            .Select(a => a.Id).ToListAsync(ct);
        var prepared = 0;
        foreach (var id in ids)
        {
            try
            {
                var app = await Query().FirstAsync(a => a.Id == id, ct);
                if (await TryPrepareAsync(app, ct)) prepared++;
            }
            catch (DbUpdateConcurrencyException)
            {
                db.ChangeTracker.Clear();
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                db.ChangeTracker.Clear();
                log.LogError(e, "Не удалось подготовить черновик для заявки {Id}", id);
            }
        }
        return prepared;
    }

    /// <summary>Строит и сохраняет черновик для одной заявки. Возвращает false, если не вышло (попытка учтена).</summary>
    public async Task<bool> TryPrepareAsync(LoanApplication app, CancellationToken ct)
    {
        app.RegisterAiDraftAttempt();
        try
        {
            app.SetAiDraft(await aiDrafts.BuildAsync(app, ct));
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (Exception e) when (e is not OperationCanceledException and not Microsoft.EntityFrameworkCore.DbUpdateException)
        {
            // Любая неудача — это попытка: иначе воркер повторял бы её на каждом такте бесконечно.
            log.LogWarning(e, "Черновик для заявки {Number} не построен (попытка {Attempts})", app.Number, app.AiDraftAttempts);
            await db.SaveChangesAsync(ct);
            return false;
        }
    }

    /// <summary>
    /// Симулятор принимает черновики ИИ. <paramref name="force"/> — без ожидания живого аналитика (кнопка в демо).
    /// </summary>
    public async Task<List<string>> RunSimulatorAsync(bool force, CancellationToken ct)
    {
        var threshold = clock.GetUtcNow().UtcDateTime.AddSeconds(-simulatorOptions.Value.DelaySeconds);
        var ids = await db.Applications.Where(a => a.Status == ApplicationStatus.ManualReview).Select(a => a.Id).ToListAsync(ct);
        var decided = new List<string>();
        foreach (var id in ids)
        {
            try
            {
                var app = await Query().FirstAsync(a => a.Id == id, ct);
                if (app.AiDraft is null && force) await TryPrepareAsync(app, ct);
                if (app.AiDraft is null) continue;
                if (!force && app.AiDraft.CreatedAt > threshold) continue; // даём живому аналитику шанс
                if (!simulator.TryDecide(app)) continue;
                await db.SaveChangesAsync(ct);
                decided.Add(app.Number);
            }
            catch (DbUpdateConcurrencyException)
            {
                db.ChangeTracker.Clear(); // решение уже принял человек
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                db.ChangeTracker.Clear();
                log.LogError(e, "Симулятор не смог обработать заявку {Id}", id);
            }
        }
        return decided;
    }
}
