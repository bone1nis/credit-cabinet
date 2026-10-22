using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Integrations.Bureau;
using CreditCabinet.Api.Integrations.Registry;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Risk;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Applications.Processing;

/// <summary>
/// Автоматические этапы после отправки: проверка полноты → обогащение (ЕГРЮЛ, БКИ) → оценка риска (ML) → решение (правила).
/// Если внешний сервис недоступен, заявка остаётся на своём этапе, а фоновый обработчик повторяет шаг:
/// заявка не теряется и не уходит в отказ из-за сбоя ML.
/// </summary>
public sealed class ApplicationPipeline(
    AppDbContext db,
    LoanCatalog catalog,
    IOptions<DecisionRules> rules,
    IOptions<IntegrationsOptions> integrations,
    IOptions<PipelineOptions> pipelineOptions,
    IRegistryClient registry,
    ICreditBureauClient bureau,
    IScoringClient scoring,
    TimeProvider clock,
    ILogger<ApplicationPipeline> log)
{
    public const string RulesActor = "Система (правила решения)";
    public const string ScoringActor = "Система (оценка риска)";

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    /// <summary>Проходит этапы, пока может. После каждого шага сохраняет: статус виден клиенту сразу.</summary>
    public async Task RunAsync(LoanApplication app, CancellationToken ct = default, bool respectBackoff = false)
    {
        while (StatusMachine.IsSystemStage(app.Status))
        {
            var moved = await StepAsync(app, respectBackoff, ct);
            await db.SaveChangesAsync(ct);
            if (!moved) return;
        }
    }

    private async Task<bool> StepAsync(LoanApplication app, bool respectBackoff, CancellationToken ct)
    {
        var now = Now;
        var product = catalog.Require(app.Product);
        if (respectBackoff && app.Processing is { } p && p.NextAttemptAt > now) return false;

        switch (app.Status)
        {
            case ApplicationStatus.Submitted:
                app.Advance(ApplicationStatus.Completeness, LoanApplication.SystemActor, "Проверка полноты заявки", now);
                return true;

            case ApplicationStatus.Completeness:
                var missing = app.MissingRequiredDocuments(product);
                if (missing.Count > 0)
                {
                    app.RequestMissingDocuments(missing, now);
                    return true;
                }
                app.Advance(ApplicationStatus.Enrichment, LoanApplication.SystemActor,
                    "Проверка полноты пройдена: поля и документы на месте", now);
                return true;

            case ApplicationStatus.Enrichment:
                return await EnrichAsync(app, now, ct);

            case ApplicationStatus.Scoring:
                return await ScoreAsync(app, now, ct);

            case ApplicationStatus.Decision:
                await DecideAsync(app, product, now, ct);
                return true;

            default:
                return false;
        }
    }

    private async Task<bool> EnrichAsync(LoanApplication app, DateTime now, CancellationToken ct)
    {
        try
        {
            var inn = ApplicationValidator.Digits(app.Form.Inn);
            var company = await registry.GetCompanyAsync(inn, ct);
            var history = await bureau.GetHistoryAsync(inn, ct);
            var stub = integrations.Value.Mode.Equals("Stub", StringComparison.OrdinalIgnoreCase);
            app.SetEnrichment(new EnrichmentSnapshot
            {
                Registry = company, CreditHistory = history, At = now, Source = stub ? "stub" : "ml-services",
            });
            app.SetProcessing(null);
            var text = "Получены данные "
                       + (company is null ? "реестра: сведения о компании не подтверждены" : "ЕГРЮЛ")
                       + " и "
                       + (history is null ? "кредитной истории: сведения не подтверждены" : "кредитной истории")
                       + (stub ? " (тестовые данные)" : "");
            app.Advance(ApplicationStatus.Scoring, LoanApplication.SystemActor, text, now);
            return true;
        }
        catch (MlUnavailableException e)
        {
            MarkUnavailable(app, "Проверка данных компании", e, now);
            return false;
        }
    }

    private async Task<bool> ScoreAsync(LoanApplication app, DateTime now, CancellationToken ct)
    {
        try
        {
            var request = ApplicationFacts.BuildScoreRequest(app, now);
            if (request is null)
            {
                app.SetScoring(null);
                app.SetProcessing(null);
                app.Advance(ApplicationStatus.Decision, ScoringActor,
                    "Скоринг пропущен: недостаточно исходных данных для оценки риска", now);
                return true;
            }
            var snapshot = await scoring.ScoreAsync(request, ct);
            app.SetScoring(snapshot);
            app.SetProcessing(null);
            var risk = snapshot.RiskLevel switch { RiskLevel.Low => "низкий риск", RiskLevel.Medium => "средний риск", _ => "высокий риск" };
            app.Advance(ApplicationStatus.Decision, ScoringActor,
                $"Оценка риска: {snapshot.Score} из 100, {risk}, модель {snapshot.ModelVersion}"
                + (snapshot.IsStub ? " (заглушка backend, не ML-модель)" : ""), now);
            return true;
        }
        catch (MlUnavailableException e)
        {
            MarkUnavailable(app, "Оценка риска", e, now);
            return false;
        }
    }

    private async Task DecideAsync(LoanApplication app, LoanProduct product, DateTime now, CancellationToken ct)
    {
        var input = ApplicationFacts.BuildDecisionInput(app, product, app.Scoring, now, rules: rules.Value);
        var result = DecisionEngine.Decide(input, rules.Value);
        app.SetNavigator(await NavigatorEvaluation.CaptureWithCandidateChecksAsync(app, product, rules.Value, scoring, now, ct));
        app.SetDecisionTrace(result.Trace);
        if (result.Outcome is null)
            app.Advance(ApplicationStatus.ManualReview, RulesActor,
                $"Направлена специалисту: {Lower(result.Trace[^1])}", now);
        else
            app.ApplyOutcome(result.Outcome, RulesActor, rules.Value, now, ApplicationFacts.Quote(app, product, rules.Value, now));
    }

    private void MarkUnavailable(LoanApplication app, string what, MlUnavailableException e, DateTime now)
    {
        var options = pipelineOptions.Value;
        var attempts = (app.Processing?.Attempts ?? 0) + 1;
        var delay = Math.Min(options.RetryMaxSeconds, options.RetryBaseSeconds * Math.Pow(2, Math.Min(attempts - 1, 10)));
        var message = $"{what} временно недоступна. Повторим автоматически, заявка сохранена.";
        app.SetProcessing(new ProcessingState { Message = message, Attempts = attempts, NextAttemptAt = now.AddSeconds(delay) });
        if (attempts == 1) app.Note(LoanApplication.SystemActor, message, now);
        log.LogWarning(e, "{What} недоступна для заявки {Number}, попытка {Attempts}, повтор через {Delay} с",
            what, app.Number, attempts, delay);
    }

    private static string Lower(string text) => text.Length > 0 ? char.ToLowerInvariant(text[0]) + text[1..] : text;
}
