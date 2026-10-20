using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Data;
using CreditCabinet.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Services;

/// <summary>
/// Работа фонового обработчика одним проходом: повтор автоматических этапов после сбоя ML,
/// черновики ИИ для ручной проверки, симулятор аналитика. Вызывается воркером по таймеру и вручную (для демо и тестов).
/// </summary>
public sealed class BackgroundJobs(
    AppDbContext db,
    ApplicationPipeline pipeline,
    AiDraftService aiDrafts,
    AnalystSimulator simulator,
    IOptions<PipelineOptions> pipelineOptions,
    IOptions<SimulatorOptions> simulatorOptions,
    TimeProvider clock,
    ILogger<BackgroundJobs> log)
{
    private static readonly ApplicationStatus[] SystemStages =
    [
        ApplicationStatus.Submitted, ApplicationStatus.Completeness, ApplicationStatus.Enrichment,
        ApplicationStatus.Scoring, ApplicationStatus.Decision,
    ];

    private IQueryable<LoanApplication> Query() => db.Applications.Include(a => a.History);

    public async Task RunOnceAsync(CancellationToken ct)
    {
        await ResumePipelineAsync(ct);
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

public sealed class PipelineWorker(
    IServiceScopeFactory scopes, IOptions<PipelineOptions> options, ILogger<PipelineWorker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Value.WorkerEnabled) return;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(Math.Max(1, options.Value.WorkerIntervalSeconds)));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                await scope.ServiceProvider.GetRequiredService<BackgroundJobs>().RunOnceAsync(stoppingToken);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                log.LogError(e, "Сбой фонового обработчика");
            }
        } while (await WaitAsync(timer, stoppingToken));
    }

    private static async Task<bool> WaitAsync(PeriodicTimer timer, CancellationToken ct)
    {
        try
        {
            return await timer.WaitForNextTickAsync(ct);
        }
        catch (OperationCanceledException)
        {
            return false;
        }
    }
}
