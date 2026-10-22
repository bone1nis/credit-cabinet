using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Navigator;
using CreditCabinet.Domain.Pricing;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Domain.Decisioning;

/// <summary>
/// Движок решения — правила поверх скоринга. Скоринг оценивает риск, решение принимают правила:
/// это и есть разделение «скоринг ≠ решение» из ТЗ. Чистая функция, без обращений к БД и сети.
/// </summary>
public static class DecisionEngine
{
    /// <summary>
    /// Два заранее ограниченных типа изменения в том же продукте; не оптимизатор и не команда по заявке.
    /// Исходный запрос, проходящий правила, не получает искусственных альтернатив.
    /// </summary>
    public static IReadOnlyList<AlternativeEvaluation> EvaluateAlternatives(DecisionInput input, DecisionRules rules,
        bool forAnalyst = false)
    {
        var form = input.Form;
        var product = input.Product;
        if (form.Amount is not > 0 || form.Term is not > 0 || form.Revenue is not > 0
            || form.Expenses is null || form.Debt is null || form.Payments is null || MissingFacts(input).Count > 0)
            return [];
        var requested = form.Amount.Value;
        var requestedTerm = form.Term.Value;
        if (ValidateCandidate(input, rules, requested, requestedTerm, forAnalyst).Count == 0) return [];

        var result = new List<AlternativeEvaluation>();
        var net = LoanMath.MonthlyNet(form);
        if (net is > 0)
        {
            var targetPayment = net.Value * rules.MaxDebtLoad - form.Payments.Value;
            var byPayment = LoanMath.PrincipalForPayment(targetPayment, requestedTerm, product.Rate);
            var byRevenue = form.Revenue.Value * rules.MaxAmountToRevenue;
            var upper = Math.Min(Math.Min(byPayment, byRevenue), Math.Min(product.MaxAmount, requested - 1));
            if (double.IsFinite(upper) && upper >= product.MinAmount)
            {
                var amount = (long)(Math.Floor(upper / 100_000) * 100_000);
                if (amount >= product.MinAmount)
                    result.Add(new AlternativeEvaluation(AlternativeKind.LowerAmount, amount, requestedTerm,
                        ValidateCandidate(input, rules, amount, requestedTerm, forAnalyst)));
            }
        }
        // Максимальный разрешённый срок — единственный заранее выбранный кандидат, без перебора сроков.
        if (requestedTerm < product.MaxTerm)
            result.Add(new AlternativeEvaluation(AlternativeKind.LongerTerm, requested, product.MaxTerm,
                ValidateCandidate(input, rules, requested, product.MaxTerm, forAnalyst)));
        return result;
    }

    /// <summary>Заявленная выручка относительно выручки по ФНС выходит за допустимые границы — описание противоречия; иначе null.</summary>
    public static string? RevenueContradiction(DecisionInput input, DecisionRules rules)
    {
        if (input.FnsRevenue12m is not > 0 || input.Form.Revenue is not > 0) return null;
        var ratio = (double)input.Form.Revenue.Value / input.FnsRevenue12m.Value;
        if (ratio >= rules.RevenueMismatchMin && ratio <= rules.RevenueMismatchMax) return null;
        return $"Заявленная выручка {ApplicationValidator.Rub(input.Form.Revenue.Value)} расходится с данными ФНС {ApplicationValidator.Rub(input.FnsRevenue12m.Value)}";
    }

    public static DecisionResult Decide(DecisionInput input, DecisionRules rules)
    {
        var trace = new List<string>();

        // 1. Стоп-факторы.
        var stopDecision = CheckStopFactors(input.CompanyStatus, input.BusinessAgeMonths, input.CurrentOverdueDays, rules);
        if (stopDecision is not null) return stopDecision;
        trace.Add("Подтверждённые стоп-факторы не найдены");

        if (input.Scoring is null)
        {
            trace.Add("Нет оценки риска: недостаточно исходных данных — решение за аналитиком");
            return new DecisionResult(null, trace);
        }
        // Заявленные сведения резко расходятся с реестром: это противоречие, а не повод для отказа по оценке.
        // Нужна проверка человеком, а оценка, построенная на таких цифрах, не считается основанием решения.
        if (RevenueContradiction(input, rules) is { } contradiction)
        {
            trace.Add(contradiction);
            trace.Add("Сведения противоречивы — решение за аналитиком после проверки");
            return new DecisionResult(null, trace);
        }
        var score = input.Scoring.Score;

        // 2. Зона оценки.
        var zone = ScoreZone(score, rules);
        trace.Add($"Оценка риска {score} из 100 — {zone} зона");

        if (zone == "низкая")
        {
            var negatives = input.Scoring.Factors.Where(f => f.Impact == "negative").Select(f => f.Text).ToList();
            var why = negatives.Count > 0 ? $" Что снижает оценку: {string.Join("; ", negatives.Select(Lower))}." : "";
            return new DecisionResult(
                new DecisionOutcome(
                    DecisionKind.Decline,
                    $"Оценка риска ниже порога банка.{why}",
                    DeclineReasons: [DeclineReason.LowScore]),
                trace);
        }

        if (zone == "пограничная")
        {
            trace.Add("Пограничная зона — решение принимает аналитик");
            return new DecisionResult(null, trace);
        }

        var missingFacts = MissingFacts(input);
        if (missingFacts.Count > 0)
        {
            trace.AddRange(missingFacts);
            trace.Add("Недостаточно подтверждённых сведений — решение за аналитиком");
            return new DecisionResult(null, trace);
        }

        // Неизвестные финансы не становятся нулевыми значениями при расчёте кандидата.
        if (input.Form.Amount is null || input.Form.Term is null || input.Form.Revenue is null
            || input.Form.Expenses is null || input.Form.Payments is null || input.Form.Debt is null)
        {
            trace.Add("Недостаточно данных для проверки условий — решение за аналитиком");
            return new DecisionResult(null, trace);
        }

        var formViolations = ValidateForm(input.Form, input.Product);
        if (formViolations.Count > 0)
        {
            trace.AddRange(formViolations);
            trace.Add("Исходные сведения не соответствуют требованиям анкеты или продукта — нужна проверка аналитика");
            return new DecisionResult(null, trace);
        }

        // 3. Соразмерность суммы: высокая и средняя зоны.
        var payment = LoanMath.RequestedPayment(input.Form, input.Product);
        var load = LoanMath.DebtLoad(payment, input.Form);
        var ratio = LoanMath.AmountToRevenue(input.Form);
        var overLoad = load is null || load > rules.MaxDebtLoad;
        var overRevenue = ratio is null || ratio > rules.MaxAmountToRevenue;
        trace.Add($"Долговая нагрузка {Pct(load)} при пороге {Pct(rules.MaxDebtLoad)}; сумма к выручке {Pct(ratio)} при пороге {Pct(rules.MaxAmountToRevenue)}");

        if (overLoad || overRevenue)
        {
            var (amount, term) = LoanMath.SuggestCounterOffer(input.Form, input.Product, rules.MaxDebtLoad);
            if (amount >= (input.Form.Amount ?? 0) || amount < input.Product.MinAmount)
            {
                trace.Add("Подобрать встречное предложение в пределах продукта не удалось — решение за аналитиком");
                return new DecisionResult(null, trace);
            }
            var violations = ValidateCandidate(input, rules, amount, term);
            if (violations.Count > 0)
            {
                trace.AddRange(violations.Select(v => $"Кандидат исключён: {v}"));
                return new DecisionResult(null, trace);
            }
            var reason = overLoad ? OfferReason.Dti : OfferReason.Revenue;
            trace.Add($"Другие условия: {ApplicationValidator.Rub(amount)} на {term} мес.");
            return new DecisionResult(
                new DecisionOutcome(
                    DecisionKind.CounterOffer,
                    reason == OfferReason.Dti
                        ? $"Платежи по запрошенной сумме заняли бы {Pct(load)} денег, которые остаются после расходов. Банк ориентируется на нагрузку до {Pct(rules.MaxDebtLoad)}, поэтому предлагает меньшую сумму на более длинный срок."
                        : "Запрошенная сумма велика относительно годовой выручки, поэтому банк предлагает меньшую сумму.",
                    amount,
                    term,
                    reason),
                trace);
        }

        if (zone == "высокая")
        {
            trace.Add("Высокая оценка, сумма в лимите и соразмерна выручке — одобрено");
            return new DecisionResult(
                new DecisionOutcome(DecisionKind.Approve, "Заявка одобрена на запрошенных условиях: оценка высокая, сумма соразмерна выручке."),
                trace);
        }

        trace.Add("Средняя оценка при соразмерной сумме — автоматического правила нет, решение за аналитиком");
        return new DecisionResult(null, trace);
    }

    /// <summary>
    /// Независимая проверка заданных условий по текущим правилам и снимку оценки.
    /// Пустой список означает допустимость кандидата, а не одобрение или создание оффера.
    /// Генерация других кандидатов здесь не выполняется; исходная анкета не меняется.
    /// forAnalyst разрешает проверку условий для ручного рассмотрения в пограничной зоне,
    /// не снимая стоп-факторов и остальных ограничений.
    /// </summary>
    public static IReadOnlyList<string> ValidateCandidate(DecisionInput input, DecisionRules rules, long amount, int term,
        bool forAnalyst = false) => InspectCandidate(input, rules, amount, term, forAnalyst).Select(f => f.Detail).ToList();

    public static DiagnosticResult Diagnose(DecisionInput input, DecisionRules rules)
    {
        var findings = InspectCandidate(input, rules, input.Form.Amount, input.Form.Term, false).ToList();
        var zone = input.Scoring is null ? null : ScoreZone(input.Scoring.Score, rules);
        if (zone == "средняя")
            findings.Add(new("risk_review_required", "data", "confirmed", [],
                "Требуется рассмотрение специалистом банка.", "Средняя зона — автоматического правила одобрения нет"));
        // Заявленная выручка резко расходится с реестром: сведения требуют проверки, а не отказа по оценке.
        // Только в диагностике: решения сотрудника этим правилом не блокируются.
        if (RevenueContradiction(input, rules) is not null)
            findings.Add(new("revenue_registry_mismatch", "data", "unknown", ["form.revenue"],
                "Заявленная выручка заметно отличается от данных реестра: проверьте сумму и период.",
                "Выручка расходится с данными ФНС"));
        var blocked = findings.Any(f => f.Code is "confirmed_stop" or "risk_declined");
        return new(blocked ? "blocked" : findings.Count == 0 ? "passes_checks" : "needs_review", findings);
    }

    private static IReadOnlyList<DiagnosticFinding> InspectCandidate(DecisionInput input, DecisionRules rules,
        long? amount, int? term, bool forAnalyst)
    {
        var candidate = input.Form.WithTerms(amount, term);
        var findings = new List<DiagnosticFinding>();
        void Add(string code, string category, string confirmation, string[] fields, string message, string detail) =>
            findings.Add(new(code, category, confirmation, fields, message, detail));
        var (_, stopTexts) = StopFactors(input.CompanyStatus, input.BusinessAgeMonths, input.CurrentOverdueDays, rules);
        foreach (var text in stopTexts)
            Add("confirmed_stop", "stop_factor", "confirmed", [],
                "Подтверждено ограничение, препятствующее выдаче кредита. Изменение суммы или срока его не устраняет.", $"Стоп-фактор: {text}");
        findings.AddRange(MissingFactFindings(input));
        var zone = input.Scoring is null ? null : ScoreZone(input.Scoring.Score, rules);
        if (zone is null)
            Add("required_fact_missing", "data", "unknown", [], "Недостаточно данных для оценки риска.", "Нет оценки риска для проверки условий");
        else if (zone == "низкая" || (zone == "пограничная" && !forAnalyst))
            Add(zone == "низкая" ? "risk_declined" : "risk_review_required", "data", "confirmed", [],
                zone == "низкая" ? "Проверка риска не позволяет подтвердить условия кредита." : "Требуется рассмотрение специалистом банка.",
                "Оценка риска не допускает подбор условий в данном режиме рассмотрения");
        foreach (var error in ValidateFormFields(candidate, input.Product))
        {
            var category = error.Key is "amount" ? "amount" : error.Key is "term" or "purpose" ? "product" : "data";
            var unknown = error.Key switch
            {
                "amount" => candidate.Amount is null, "term" => candidate.Term is null,
                "revenue" => candidate.Revenue is null, "expenses" => candidate.Expenses is null,
                "debt" => candidate.Debt is null, "payments" => candidate.Payments is null,
                "company" => candidate.Company is null, _ => false,
            };
            Add(unknown ? "required_fact_missing" : "form_invalid", category, unknown ? "unknown" : "confirmed", [$"form.{error.Key}"],
                "Необходимо проверить указанные параметры заявки.", $"{error.Key}: {error.Value}");
        }
        var payment = LoanMath.RequestedPayment(candidate, input.Product);
        var load = LoanMath.DebtLoad(payment, candidate);
        var ratio = LoanMath.AmountToRevenue(candidate);
        if (load is null || !double.IsFinite(load.Value) || load > rules.MaxDebtLoad)
            Add("debt_load_limit", "debt_load", load is null || !double.IsFinite(load.Value) ? "unknown" : "confirmed",
                ["form.revenue", "form.expenses", "form.payments"],
                load is null ? "Недостаточно данных для проверки долговой нагрузки." : "Проверка долговой нагрузки не подтверждает запрошенные условия.",
                $"Долговая нагрузка {Pct(load)} при пороге {Pct(rules.MaxDebtLoad)}");
        if (ratio is null || !double.IsFinite(ratio.Value) || ratio > rules.MaxAmountToRevenue)
            Add("amount_limit", "amount", ratio is null || !double.IsFinite(ratio.Value) ? "unknown" : "confirmed",
                ["form.amount", "form.revenue"],
                ratio is null ? "Недостаточно данных для проверки суммы." : "Запрошенная сумма не соответствует ограничениям по выручке.",
                $"Сумма к выручке {Pct(ratio)} при пороге {Pct(rules.MaxAmountToRevenue)}");
        return findings;
    }

    private static List<string> ValidateForm(ApplicationForm form, LoanProduct product) =>
        ValidateFormFields(form, product).Select(e => $"{e.Key}: {e.Value}").ToList();

    private static List<KeyValuePair<string, string>> ValidateFormFields(ApplicationForm form, LoanProduct product)
    {
        var violations = ApplicationValidator.ValidateSubmission(form, product).ToList();
        try { ApplicationValidator.EnsureDraftSane(form, []); }
        catch (DomainException e) when (e.Kind == DomainErrorKind.Validation) { violations.AddRange(e.Fields!); }
        return violations;
    }

    /// <summary>Подтверждённые стопы проверяются независимо от наличия оценки риска.</summary>
    public static DecisionResult? CheckStopFactors(CompanyStatus? status, int? businessAgeMonths, int? currentOverdueDays,
        DecisionRules rules)
    {
        var trace = new List<string>();
        var (stops, stopTexts) = StopFactors(status, businessAgeMonths, currentOverdueDays, rules);
        if (stops.Count > 0)
        {
            trace.Add($"Стоп-фактор: {string.Join("; ", stopTexts)}");
            return new DecisionResult(
                new DecisionOutcome(
                    DecisionKind.Decline,
                    $"Автоматический отказ по стоп-фактору: {string.Join("; ", stopTexts)}. Это условия, которые нельзя исправить в рамках заявки: подайте новую, когда они изменятся.",
                    DeclineReasons: stops),
                trace);
        }
        return null;
    }

    private static (List<DeclineReason> Reasons, List<string> Texts) StopFactors(CompanyStatus? status, int? businessAgeMonths, int? currentOverdueDays, DecisionRules rules)
    {
        var stops = new List<DeclineReason>();
        var stopTexts = new List<string>();
        if (status is { } knownStatus && knownStatus != CompanyStatus.Active)
        {
            stops.Add(DeclineReason.CompanyStatus);
            stopTexts.Add("компания ликвидируется, ликвидирована или в банкротстве");
        }
        if (currentOverdueDays > rules.StopOverdueDays)
        {
            stops.Add(DeclineReason.Overdue);
            stopTexts.Add($"текущая просрочка больше {rules.StopOverdueDays} дней");
        }
        if (businessAgeMonths < rules.StopBusinessAgeMonths)
        {
            stops.Add(DeclineReason.BusinessAge);
            stopTexts.Add($"бизнесу меньше {rules.StopBusinessAgeMonths} месяцев");
        }
        return (stops, stopTexts);
    }

    private static List<string> MissingFacts(DecisionInput input) => MissingFactFindings(input).Select(f => f.Detail).ToList();

    private static List<DiagnosticFinding> MissingFactFindings(DecisionInput input)
    {
        var missing = new List<DiagnosticFinding>();
        if (input.CompanyStatus is null) missing.Add(new("required_fact_missing", "data", "unknown", ["enrichment.registry"],
            "Статус компании не подтверждён.", "companyStatus: статус компании не подтверждён"));
        if (input.BusinessAgeMonths is null) missing.Add(new("required_fact_missing", "data", "unknown", ["form.company.registeredAt"],
            "Дата регистрации не известна.", "businessAgeMonths: дата регистрации не известна"));
        if (input.CurrentOverdueDays is null) missing.Add(new("required_fact_missing", "data", "unknown", ["enrichment.creditHistory"],
            "Нет подтверждённых сведений кредитной истории.", "currentOverdueDays: нет сведений о текущей просрочке"));
        return missing;
    }

    private static string ScoreZone(int score, DecisionRules rules)
    {
        string zone;
        if (score >= rules.HighScoreMin) zone = "высокая";
        else if (score >= rules.MediumScoreMin) zone = "средняя";
        else if (score >= rules.LowScoreBelow) zone = "пограничная";
        else zone = "низкая";
        return zone;
    }

    private static string Pct(double? value) => value is null ? "—" : $"{Math.Round(value.Value * 100)}%";

    private static string Lower(string text) => text.Length > 0 ? char.ToLowerInvariant(text[0]) + text[1..] : text;
}
