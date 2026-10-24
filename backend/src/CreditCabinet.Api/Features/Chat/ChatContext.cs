using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Navigator;

namespace CreditCabinet.Api.Features.Chat;

/// <summary>Только разрешённые публичные данные. Банковские пороги/Detail/trace в ML не передаются.</summary>
public sealed record ChatContext(string Id, JsonElement Payload)
{
    public static ChatContext Cashflow(JsonElement analysis, JsonElement? financialData = null)
    {
        JsonNode? Metrics(string key) => analysis.GetProperty(key).ValueKind == JsonValueKind.Null ? null
            : new JsonObject(new[] { "minimum_balance", "cash_gap", "first_gap_date", "loan_payment", "min_payment_reserve" }
                .Select(name => KeyValuePair.Create<string, JsonNode?>(name, JsonNode.Parse(analysis.GetProperty(key).GetProperty(name).GetRawText()))));
        var flow = new JsonObject
        {
            ["status"] = analysis.GetProperty("status").GetString(),
            ["model_mode"] = analysis.GetProperty("model").GetProperty("mode").GetString(),
            ["baseline"] = Metrics("baseline"), ["scenario"] = Metrics("scenario"),
            ["signals"] = new JsonArray(analysis.GetProperty("signals").EnumerateArray().Select(s => (JsonNode)new JsonObject
            {
                ["id"] = s.GetProperty("id").GetString(), ["kind"] = s.GetProperty("kind").GetString(),
                ["reliability"] = s.GetProperty("reliability").GetString(),
            }).ToArray()),
            ["warnings"] = JsonNode.Parse(analysis.GetProperty("warnings").GetRawText()),
        };
        return Create(new JsonObject { ["data_origin"] = analysis.GetProperty("data_origin").GetString(), ["cashflow"] = flow },
            financialData?.GetRawText() ?? "cashflow");
    }

    public static ChatContext Application(LoanApplication app, NavigatorView? view, DateOnly day)
    {
        var context = new JsonObject { ["data_origin"] = "synthetic" };
        if (view is { Current: true })
        {
            // Public groups include human review, which may coexist with verified alternatives.
            var obstacles = new JsonArray();
            foreach (var finding in view.Obstacles.GroupBy(o => PublicCopy(o).Kind).Select(g => g.First()))
            {
                var (kind, explanation, action, ineffective) = PublicCopy(finding);
                obstacles.Add(new JsonObject { ["id"] = "obstacle-" + obstacles.Count, ["kind"] = kind,
                    ["explanation"] = explanation, ["actions"] = new JsonArray(JsonValue.Create(action)),
                    ["ineffective_changes"] = new JsonArray(JsonValue.Create(ineffective)) });
            }
            // Варианты выбираемы только в ручной проверке: в других статусах карта их скрывает, и чат их не перечисляет.
            var permitted = app.Status == ApplicationStatus.ManualReview && view.CandidateState == "complete" && view.Obstacles.All(o => o.Confirmation != "unknown"
                && PublicCopy(o).Kind is "amount_limit" or "payment_limit" or "review_required");
            var candidates = new JsonArray();
            foreach (var c in permitted ? view.Candidates.Take(2) : [])
                candidates.Add(new JsonObject { ["id"] = c.CandidateId, ["product_id"] = app.Product,
                    ["validation_state"] = "passed", ["amount"] = c.Amount, ["term_months"] = c.Term,
                    ["monthly_payment"] = c.Schedule.RegularPayment, ["total_cost"] = c.Schedule.TotalRepayment,
                    ["purchase_shortfall"] = c.Coverage.Known ? c.Coverage.Uncovered : null });
            var outcome = view.Obstacles.Any(o => o.Category == "stop_factor") ? "declined"
                : view.Obstacles.Any(o => o.Confirmation == "unknown") ? "insufficient_data"
                : obstacles.Count == 0 && view.OriginalRequestStatus == "passes_checks" ? "approved" : "action_required";
            context["diagnosis"] = new JsonObject { ["source"] = "prototype_rules", ["outcome"] = outcome,
                ["obstacles"] = obstacles, ["candidates"] = candidates };
        }
        // Bind even an empty/stale diagnosis to owner-independent opaque application/version/day identity.
        return Create(context, $"{app.Id:N}:{app.Version}:{view?.Revision}:{view?.Current}:{day:yyyy-MM-dd}");
    }

    private static ChatContext Create(JsonObject context, string scope = "cashflow")
    {
        var hash = Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(scope + context.ToJsonString()))).ToLowerInvariant();
        var id = "chat:" + hash;
        context["context_id"] = id;
        return new(id, JsonSerializer.SerializeToElement(context));
    }

    private static (string Kind, string Explanation, string Action, string Ineffective) PublicCopy(string category) => category switch
    {
        "amount" => ("amount_limit", "Запрошенная сумма превышает допустимую по проверке правил.",
            "Сравните проверенные варианты; при нехватке средств на покупку оцените собственное участие.",
            "Увеличение срока не снимает абсолютное ограничение по сумме."),
        "debt_load" => ("payment_limit", "Платёж исходного запроса высок относительно доступного потока средств.",
            "Сравните варианты меньшей суммы или большего срока, уже проверенные системой.",
            "Обещание будущей выручки без подтверждённых данных не устраняет ограничение."),
        "stop_factor" => ("stop_factor", "Подтверждено ограничение, препятствующее финансированию на текущих данных.",
            "Если сведения ошибочны, обратитесь к сотруднику для проверки источника.",
            "Меньшая сумма, больший срок или другой продукт сами по себе не снимают стоп-фактор."),
        "product" => ("product_mismatch", "Параметры запроса не соответствуют выбранному продукту.",
            "Уточните цель или параметры и повторите проверку в рамках доступного процесса.",
            "Снижение платежа не устраняет несоответствие продукту."),
        _ => ("missing_data", "Для завершения проверки требуется уточнение сведений или рассмотрение специалистом.",
            "Проверьте указанные в диагностике данные и запросы банка; при необходимости обратитесь к сотруднику.",
            "Изменение суммы или срока не заменяет уточнение сведений и банковскую проверку."),
    };

    private static (string Kind, string Explanation, string Action, string Ineffective) PublicCopy(DiagnosticFinding finding) =>
        finding is { Code: "risk_review_required", Category: "data", Confirmation: "confirmed" }
            ? ("review_required", "Требуется рассмотрение специалистом банка.",
                "Сравните уже проверенные варианты, если они представлены, и передайте выбор сотруднику.",
                "Изменение срока само по себе не заменяет рассмотрение специалистом.")
            : PublicCopy(finding.Category);
}
