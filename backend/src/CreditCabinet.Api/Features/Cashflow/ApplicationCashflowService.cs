using System.Text.Json;
using CreditCabinet.Api.Common;
using CreditCabinet.Api.Features.Applications.Assistance;
using CreditCabinet.Api.Features.Applications.Commands;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Features.Cashflow.Commands;
using CreditCabinet.Api.Features.Cashflow.Dtos;
using CreditCabinet.Api.Features.Files;
using CreditCabinet.Api.Integrations.Statements;
using CreditCabinet.Api.Integrations.Stubs;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Pricing;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Cashflow;

/// <summary>
/// Стресс-тест денежного потока по заявке: вход ML собирает backend из выписки, приложенной к заявке, и анкеты.
/// Клиент задаёт только сценарий. Ничего не сохраняет, в решение банка не входит; операции выписки не логируются.
/// </summary>
public sealed class ApplicationCashflowService(
    CashflowService ml, FileService files, InsightsService insights, LoanCatalog catalog, IOptions<DecisionRules> rules, TimeProvider clock)
{
    public async Task<ApplicationCashflowDto> AnalyzeAsync(LoanApplication app, ApplicationCashflowRequest request, Guid userId, CancellationToken ct)
    {
        if (request.RevenueDropPct is < 0 or > 100 || request.ExpensesGrowthPct is < 0 or > 300 || request.ClientDelayDays is < 0 or > 180)
            throw DomainException.Validation("scenario", "Сценарий: снижение поступлений 0–100%, рост расходов 0–300%, задержка 0–180 дней.");
        if (request.Revenue is < 0 || request.Expenses is < 0 || request.Payments is < 0)
            throw DomainException.Validation("scenario", "Выручка, расходы и платежи не могут быть отрицательными.");
        var product = catalog.Require(app.Product);
        // Поля шага «Финансы» важнее сохранённой анкеты: график следует за тем, что клиент видит на экране.
        var form = app.Form with
        {
            Revenue = request.Revenue ?? app.Form.Revenue,
            Expenses = request.Expenses ?? app.Form.Expenses,
            Payments = request.Payments ?? app.Form.Payments,
        };
        var (amount, term, rate, payment) = await LoanAsync(app, product, request, ct);

        var statement = await StatementAsync(app, request.StatementFileId, userId, ct);
        var data = new Dictionary<string, object?>
        {
            ["existing_monthly_payment"] = Math.Max(0, form.Payments ?? 0),
            ["loan"] = new Dictionary<string, object?> { ["amount"] = amount, ["term_months"] = term, ["annual_rate_pct"] = Math.Round(rate * 100, 4) },
            ["scenario"] = new Dictionary<string, object?>
            {
                ["revenue_drop_pct"] = request.RevenueDropPct ?? 0,
                // Рост расходов по контракту ML раскладывается на зарезервированные категории аренды и закупок.
                ["rent_growth_pct"] = request.ExpensesGrowthPct ?? 0,
                ["purchases_growth_pct"] = request.ExpensesGrowthPct ?? 0,
                ["client_delay_days"] = request.ClientDelayDays ?? 0,
            },
        };
        if (TestCompanies.Find(form.Inn) is not null) data["data_origin"] = "synthetic";

        string source;
        bool counterparties;
        DateOnly? from = null, to = null;
        int operations = 0;
        if (statement is not null)
        {
            if (statement.From is null || statement.To is null)
                throw new ApiException(422, "statement_period_missing", "В выписке не указан период — стресс-тест по операциям не рассчитать.");
            if (statement.ClosingBalance is not { } closing)
                throw new ApiException(422, "statement_balance_missing", "В выписке нет конечного остатка по счетам — стресс-тест по операциям не рассчитать.");
            // Только операционные потоки: переводы между своими счетами, кредиты, деньги собственника и возвраты исключаются.
            var operating = statement.Operations.Where(o => StatementCategory.IsOperating(o.Category)).ToList();
            var (incomeScale, expenseScale) = Scales(operating, statement.From.Value, statement.To.Value, form);
            var transactions = operating.Select(o => new Dictionary<string, object?>
            {
                ["id"] = o.Id.Length <= 100 ? o.Id : o.Id[..100],
                ["date"] = o.Date.ToString("yyyy-MM-dd"),
                ["direction"] = o.Category == StatementCategory.Revenue ? "income" : "expense",
                ["amount"] = Math.Round(o.Amount * (o.Category == StatementCategory.Revenue ? incomeScale : expenseScale), 2),
                ["category"] = o.Category,
                ["counterparty"] = Counterparty(o),
            }).ToList();
            data["transactions"] = transactions;
            data["history_start"] = statement.From.Value.ToString("yyyy-MM-dd");
            data["history_end"] = statement.To.Value.ToString("yyyy-MM-dd");
            data["as_of_date"] = statement.To.Value.ToString("yyyy-MM-dd");
            data["opening_balance"] = closing;
            source = "statement";
            counterparties = transactions.Any(t => (string?)t["direction"] == "income" && t["counterparty"] is not null);
            (from, to, operations) = (statement.From, statement.To, transactions.Count);
        }
        else
        {
            // Без выписки — оценка по годовым цифрам анкеты; остаток неизвестен и принимается нулевым.
            if (form.Revenue is not > 0 || form.Expenses is null)
                throw new ApiException(422, "statement_required", "Нужна выписка по счёту: приложите файл выписки в формате 1С на шаге «Финансы».");
            data["monthly_aggregates"] = new Dictionary<string, object?> { ["income"] = form.Revenue.Value / 12m, ["expense"] = form.Expenses.Value / 12m };
            data["opening_balance"] = 0;
            data["as_of_date"] = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime).ToString("yyyy-MM-dd");
            source = "form_aggregates";
            counterparties = false;
        }

        var withLoan = await ml.AnalyzeAsync(new CashflowCommand(JsonSerializer.SerializeToElement(data)), ct);
        var noLoan = new Dictionary<string, object?>(data) { ["loan"] = new Dictionary<string, object?> { ["amount"] = 0, ["term_months"] = term, ["annual_rate_pct"] = 0 } };
        var withoutLoan = await ml.AnalyzeAsync(new CashflowCommand(JsonSerializer.SerializeToElement(noLoan)), ct);
        return new ApplicationCashflowDto(source, from, to, operations, Convert.ToDecimal(data["opening_balance"]),
            amount, term, rate, Math.Round(payment), counterparties, withLoan.Analysis, withoutLoan.Analysis);
    }

    /// <summary>Условия кредита в сценарии: предложение банка, если есть; иначе сумма и срок заявки (или сценария).</summary>
    private async Task<(long Amount, int Term, double Rate, double Payment)> LoanAsync(LoanApplication app, LoanProduct product, ApplicationCashflowRequest request, CancellationToken ct)
    {
        if (app.Offer is { } offer)
        {
            var offerRate = offer.Rate ?? ApplicationFacts.Quote(app, product, rules.Value, clock.GetUtcNow().UtcDateTime, app.Scoring).Rate;
            return (offer.Amount, offer.Term, offerRate, LoanMath.Annuity(offer.Amount, offer.Term, offerRate));
        }
        var amount = request.Amount ?? app.Form.Amount ?? throw DomainException.Validation("amount", "Укажите сумму кредита.");
        var term = request.Term ?? app.Form.Term ?? throw DomainException.Validation("term", "Укажите срок кредита.");
        if (app.Status == ApplicationStatus.Draft)
        {
            // Та же ставка и тот же платёж, что в «Ваша заявка» и предварительной проверке.
            var quote = await insights.WhatIfAsync(app, new WhatIfQuery(amount, term), ct);
            return (amount, term, quote.Pricing.Rate, quote.MonthlyPayment);
        }
        var rate = ApplicationFacts.Quote(app, product, rules.Value, clock.GetUtcNow().UtcDateTime, app.Scoring).Rate;
        return (amount, term, rate, LoanMath.Annuity(amount, term, rate));
    }

    /// <summary>
    /// Выписка заявки; на шаге «Финансы» — только что загруженный файл клиента (statementFileId), пока черновик ещё не сохранён.
    /// Чужой файл не читается.
    /// </summary>
    private async Task<StatementData?> StatementAsync(LoanApplication app, Guid? fileId, Guid userId, CancellationToken ct)
    {
        var id = fileId ?? app.Documents.FirstOrDefault(d => d.Key == DocumentKey.Statement && !d.Demo)?.Id;
        if (id is null) return null;
        var file = await files.GetAsync(id.Value, ct);
        if (file.OwnerUserId != userId) throw DomainException.NotFound("Файл не найден.");
        await using var stream = files.Open(file);
        using var buffer = new MemoryStream();
        await stream.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();
        // Выписка не в формате 1С (PDF, фото) без обработчика не читается — тогда считаем по анкете.
        return ClientBankStatementParser.LooksLike(bytes) ? ClientBankStatementParser.Read(bytes) : null;
    }

    /// <summary>
    /// Множители сумм операций, чтобы годовые итоги выписки совпали с выручкой и расходами в анкете.
    /// Даты и контрагенты не меняются; без значения в анкете или без операций нужного типа множитель 1.
    /// </summary>
    private static (decimal Income, decimal Expense) Scales(IReadOnlyList<StatementOperation> operations, DateOnly from, DateOnly to, ApplicationForm form)
    {
        var year = 365m / Math.Max(1, to.DayNumber - from.DayNumber + 1);
        var income = operations.Where(o => o.Category == StatementCategory.Revenue).Sum(o => o.Amount) * year;
        var expense = operations.Where(o => o.Category != StatementCategory.Revenue).Sum(o => o.Amount) * year;
        static decimal Scale(long? target, decimal actual) => target is { } t && actual > 0 ? t / actual : 1m;
        return (Scale(form.Revenue, income), Scale(form.Expenses, expense));
    }

    /// <summary>Источник для ML: имя контрагента (оно же видно клиенту в сигналах), иначе ИНН.</summary>
    private static string? Counterparty(StatementOperation o)
    {
        var label = o.CounterpartyName.Length > 0 ? o.CounterpartyName : o.CounterpartyInn;
        return label.Length == 0 ? null : label.Length <= 200 ? label : label[..200];
    }
}
