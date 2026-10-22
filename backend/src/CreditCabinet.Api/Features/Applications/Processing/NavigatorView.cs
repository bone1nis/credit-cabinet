using CreditCabinet.Domain.Navigator;
using CreditCabinet.Domain.Pricing;

namespace CreditCabinet.Api.Features.Applications.Processing;

/// <summary>Результат диагностики для показа: снимок сопоставлен с текущими данными заявки (актуален/устарел).</summary>
public sealed record NavigatorView(
    Guid Revision, DateTime CalculatedAt, bool Current, string OriginalRequestStatus,
    IReadOnlyList<DiagnosticFinding> Obstacles, string CandidateState, IReadOnlyList<CandidateView> Candidates,
    NavigatorResponse? Response);

/// <summary>Проверенный вариант с расчётом графика; это не оффер банка.</summary>
public sealed record CandidateView(
    string CandidateId, string Kind, long Amount, int Term, double Rate, LoanSchedule Schedule, CoverageResult Coverage);

/// <summary>Покрытие задачи: Known=false — стоимость покупки или собственные средства неизвестны (это не ноль).</summary>
public sealed record CoverageResult(bool Known, string? Reason, long? PurchaseCost, long? OwnFunds, long? Available, long? Uncovered);
