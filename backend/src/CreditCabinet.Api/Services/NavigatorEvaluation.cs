using System.Security.Cryptography;
using System.Text.Json;
using CreditCabinet.Api.Contracts;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Domain;

namespace CreditCabinet.Api.Services;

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

    public static NavigatorDto? Project(LoanApplication app, LoanProduct product, DecisionRules rules, DateTime now)
    {
        if (app.Navigator?.Current is not { } snapshot) return null;
        var current = snapshot.InputFingerprint == InputFingerprint(app, now)
            && snapshot.PolicyFingerprint == PolicyFingerprint(product, rules);
        return new(snapshot.Revision, snapshot.CalculatedAt, current ? "current" : "stale",
            current ? snapshot.Diagnosis.OriginalRequestStatus : "needs_review",
            current ? snapshot.Diagnosis.Obstacles.Select(f =>
                new NavigatorObstacleDto(f.Code, f.Category, f.Confirmation, f.Fields, null, f.Message)).ToList() : [],
            "not_evaluated", []);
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
