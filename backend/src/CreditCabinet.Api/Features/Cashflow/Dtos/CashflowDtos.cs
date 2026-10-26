using System.Text.Json;

namespace CreditCabinet.Api.Features.Cashflow.Dtos;

/// <summary>Вложенный financialData следует версионированной схеме cashflow, без смешения с банковским DTO.</summary>
public sealed record CashflowRequestDto(JsonElement FinancialData);
public sealed record CashflowResponseDto(JsonElement Analysis);

/// <summary>
/// Сценарий стресс-теста по заявке. Остальной вход ML собирает backend из выписки заявки и анкеты.
/// Revenue/Expenses/Payments — текущие значения полей шага «Финансы», пока черновик не сохранён; без них берётся анкета.
/// </summary>
public sealed record ApplicationCashflowRequest(double? RevenueDropPct, double? ExpensesGrowthPct, int? ClientDelayDays, long? Amount, int? Term,
    Guid? StatementFileId = null, long? Revenue = null, long? Expenses = null, long? Payments = null);

/// <summary>
/// source: statement — по операциям выписки; form_aggregates — оценка по годовым цифрам анкеты (выписки нет).
/// withLoan/withoutLoan — ответы ML (AnalyzeResponse) для сравнения «с кредитом» и «без кредита».
/// </summary>
public sealed record ApplicationCashflowDto(
    string Source, DateOnly? PeriodFrom, DateOnly? PeriodTo, int Operations, decimal OpeningBalance,
    long LoanAmount, int LoanTerm, double Rate, double MonthlyPayment, bool CounterpartiesKnown,
    JsonElement WithLoan, JsonElement WithoutLoan);
