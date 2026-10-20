namespace CreditCabinet.Domain;

public sealed record DecisionOutcome(
    DecisionKind Kind,
    string Comment,
    long? Amount = null,
    int? Term = null,
    OfferReason? OfferReason = null,
    IReadOnlyList<DocumentKey>? Documents = null,
    IReadOnlyList<DeclineReason>? DeclineReasons = null);

public sealed record DecisionInput(
    LoanProduct Product,
    ApplicationForm Form,
    CompanyStatus CompanyStatus,
    int BusinessAgeMonths,
    int CurrentOverdueDays,
    int MaxOverdueDays12m,
    ScoringSnapshot Scoring);

/// <param name="Outcome">null — решение за человеком (ручная проверка).</param>
/// <param name="Trace">Какие правила сработали и почему — для аналитика и аудита.</param>
public sealed record DecisionResult(DecisionOutcome? Outcome, IReadOnlyList<string> Trace)
{
    public bool NeedsHuman => Outcome is null;
}

/// <summary>
/// Движок решения — правила поверх скоринга. Скоринг оценивает риск, решение принимают правила:
/// это и есть разделение «скоринг ≠ решение» из ТЗ. Чистая функция, без обращений к БД и сети.
/// </summary>
public static class DecisionEngine
{
    public static DecisionResult Decide(DecisionInput input, DecisionRules rules)
    {
        var trace = new List<string>();
        var score = input.Scoring.Score;

        // 1. Стоп-факторы.
        var stops = new List<DeclineReason>();
        var stopTexts = new List<string>();
        if (input.CompanyStatus != CompanyStatus.Active)
        {
            stops.Add(DeclineReason.CompanyStatus);
            stopTexts.Add("компания ликвидируется, ликвидирована или в банкротстве");
        }
        if (input.CurrentOverdueDays > rules.StopOverdueDays)
        {
            stops.Add(DeclineReason.Overdue);
            stopTexts.Add($"текущая просрочка больше {rules.StopOverdueDays} дней");
        }
        if (input.BusinessAgeMonths < rules.StopBusinessAgeMonths)
        {
            stops.Add(DeclineReason.BusinessAge);
            stopTexts.Add($"бизнесу меньше {rules.StopBusinessAgeMonths} месяцев");
        }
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
        trace.Add("Стоп-факторы не найдены");

        // 2. Зона оценки.
        string zone;
        if (score >= rules.HighScoreMin) zone = "высокая";
        else if (score >= rules.MediumScoreMin) zone = "средняя";
        else if (score >= rules.LowScoreBelow) zone = "пограничная";
        else zone = "низкая";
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

    private static string Pct(double? value) => value is null ? "—" : $"{Math.Round(value.Value * 100)}%";

    private static string Lower(string text) => text.Length > 0 ? char.ToLowerInvariant(text[0]) + text[1..] : text;
}
