using System.Security.Cryptography;
using System.Text.Json;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Navigator;
using CreditCabinet.Domain.Pricing;

namespace CreditCabinet.Api.Features.Applications.Processing;

public static class NavigatorEvaluation
{
    public static NavigatorSnapshot Capture(LoanApplication app, LoanProduct product, DecisionRules rules, DateTime now) =>
        new(Guid.NewGuid(), now, InputFingerprint(app, now), PolicyFingerprint(product, rules),
            DecisionEngine.Diagnose(ApplicationFacts.BuildDecisionInput(app, product, app.Scoring, now, rules: rules), rules));

    public static async Task<NavigatorSnapshot> CaptureWithCandidateChecksAsync(LoanApplication app, LoanProduct product,
        DecisionRules rules, IScoringClient scoring, DateTime now, CancellationToken ct)
    {
        var snapshot = Capture(app, product, rules, now);
        // Отказ/неизвестные обязательные факты нельзя лечить пересчётом суммы или срока.
        if (snapshot.Diagnosis.OriginalRequestStatus == "blocked" || app.Scoring is null
            || snapshot.Diagnosis.Obstacles.Any(f => f.Confirmation == "unknown")
            || ApplicationFacts.BuildScoreRequest(app, now) is null)
            return snapshot;
        var original = ApplicationFacts.BuildDecisionInput(app, product, app.Scoring, now, rules: rules);
        var candidates = DecisionEngine.EvaluateAlternatives(original, rules, forAnalyst: true);
        var checks = new List<CheckedAlternative>();
        try
        {
            foreach (var candidate in candidates)
            {
                ct.ThrowIfCancellationRequested();
                var request = ApplicationFacts.BuildScoreRequest(app, now, candidate.Amount, candidate.Term);
                if (request is null) return snapshot with { CandidateRiskState = "incomplete" };
                var candidateScore = await scoring.ScoreAsync(request, ct);
                var input = ApplicationFacts.BuildDecisionInput(app, product, candidateScore, now, candidate.Amount, candidate.Term, rules);
                checks.Add(new(candidate.Kind, candidate.Amount, candidate.Term, candidateScore,
                    DecisionEngine.ValidateCandidate(input, rules, candidate.Amount, candidate.Term, forAnalyst: true)));
            }
        }
        catch (MlUnavailableException)
        {
            // Частичная пара не сохраняется и не влияет на прежнее решение/оффер.
            return snapshot with { CandidateRiskState = "incomplete" };
        }
        return snapshot with { CandidateRiskState = "complete", CandidateChecks = checks };
    }

    /// <summary>
    /// Совпадает ли опубликованный результат двух снимков: диагноз, состояние проверки и кандидаты (вид, сумма, срок, допустимость, нарушения).
    /// Время оценки, отпечатки и ревизия не сравниваются: при совпадении пересчёт сохраняет прежнюю ревизию.
    /// </summary>
    public static bool SamePublishedResult(NavigatorSnapshot previous, NavigatorSnapshot fresh) => Published(previous) == Published(fresh);

    private static string Published(NavigatorSnapshot s) => Hash(new
    {
        s.Diagnosis, s.CandidateRiskState,
        Candidates = (s.CandidateChecks ?? []).Select(c => new { c.Kind, c.Amount, c.Term, c.PassesRules, c.Violations }).ToList(),
    });

    public static NavigatorView? Evaluate(LoanApplication app, LoanProduct product, DecisionRules rules, DateTime now)
    {
        if (app.Navigator?.Current is not { } snapshot) return null;
        var current = snapshot.InputFingerprint == InputFingerprint(app, now)
            && snapshot.PolicyFingerprint == PolicyFingerprint(product, rules);
        // Кандидаты публикуются только для актуального снимка с завершённой проверкой каждого варианта.
        var candidateState = !current ? "not_evaluated" : snapshot.CandidateRiskState is "complete" or "incomplete" ? snapshot.CandidateRiskState : "not_evaluated";
        var rate = ApplicationFacts.Quote(app, product, rules, now).Rate;
        var candidates = candidateState == "complete"
            ? (snapshot.CandidateChecks ?? []).Where(c => c.PassesRules)
                .Select(c => ToCandidate(snapshot.Revision, c, rate, app.Form)).ToList()
            : [];
        return new NavigatorView(
            snapshot.Revision, snapshot.CalculatedAt, current,
            current ? snapshot.Diagnosis.OriginalRequestStatus : "needs_review",
            current ? snapshot.Diagnosis.Obstacles : [],
            candidateState, candidates,
            current ? app.Navigator.Responses.LastOrDefault(r => r.Revision == snapshot.Revision) : null);
    }

    private static CandidateView ToCandidate(Guid revision, CheckedAlternative check, double rate, ApplicationForm form)
    {
        var kind = Snake.Name(check.Kind);
        return new($"{revision:N}:{kind}", kind, check.Amount, check.Term, rate,
            LoanSchedule.Build(check.Amount, check.Term, rate), Coverage(form, check.Amount));
    }

    /// <summary>Неизвестные стоимость покупки и собственные средства не считаются нулём; неполное покрытие не объявляется ни безопасным, ни запрещённым.</summary>
    public static CoverageResult Coverage(ApplicationForm form, long amount)
    {
        if (form.PurchaseCost is null) return new(false, "Не указана стоимость покупки", null, form.OwnFunds, null, null);
        if (form.OwnFunds is null) return new(false, "Не указаны собственные средства на эту покупку", form.PurchaseCost, null, null, null);
        var available = amount + form.OwnFunds.Value;
        return new(true, null, form.PurchaseCost, form.OwnFunds, available, Math.Max(0, form.PurchaseCost.Value - available));
    }

    private static string InputFingerprint(LoanApplication app, DateTime now) => Hash(new
    {
        app.Product, app.Form, Documents = app.Documents.OrderBy(d => d.Id).ToList(),
        app.Enrichment, app.Scoring, EvaluationDate = DateOnly.FromDateTime(now),
    });

    private static string PolicyFingerprint(LoanProduct product, DecisionRules rules) => Hash(new { product, rules, Algorithm = "diagnosis-v2-candidate-risk" });

    // Object property order is canonical; collection order remains significant.
    private static string Hash<T>(T value)
    {
        using var stream = new MemoryStream();
        using (var writer = new Utf8JsonWriter(stream)) WriteCanonical(writer, JsonSerializer.SerializeToElement(value));
        return Convert.ToHexString(SHA256.HashData(stream.ToArray()));
    }

    private static void WriteCanonical(Utf8JsonWriter writer, JsonElement value)
    {
        if (value.ValueKind == JsonValueKind.Object)
        {
            writer.WriteStartObject();
            foreach (var property in value.EnumerateObject().OrderBy(p => p.Name, StringComparer.Ordinal))
            {
                writer.WritePropertyName(property.Name);
                WriteCanonical(writer, property.Value);
            }
            writer.WriteEndObject();
        }
        else if (value.ValueKind == JsonValueKind.Array)
        {
            writer.WriteStartArray();
            foreach (var item in value.EnumerateArray()) WriteCanonical(writer, item);
            writer.WriteEndArray();
        }
        else value.WriteTo(writer);
    }
}
