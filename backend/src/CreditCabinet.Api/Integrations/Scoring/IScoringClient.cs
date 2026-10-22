using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Integrations.Scoring;

/// <summary>Параметры скоринга. Первые девять — из ТЗ, остальные — предложенное расширение (docs/ml-contract.md).</summary>
public sealed record ScoreRequest(
    string Inn,
    int BusinessAgeMonths,
    long AnnualRevenue,
    double RevenueGrowth,
    long TotalDebt,
    int MaxOverdueDays12m,
    string Okved,
    long RequestedAmount,
    int TermMonths,
    long AnnualExpenses,
    long MonthlyDebtPayments,
    int CurrentOverdueDays,
    string Product,
    CompanyStatus CompanyStatus);

/// <summary>Скоринг (ml-scoring, POST /score). Тот же метод используется для «а что если».</summary>
public interface IScoringClient
{
    Task<ScoringSnapshot> ScoreAsync(ScoreRequest request, CancellationToken ct);
}
