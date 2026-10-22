namespace CreditCabinet.Api.Features.Applications.Dtos;

public sealed record NavigatorObstacleDto(string Code, string Category, string Confirmation,
    IReadOnlyList<string> Fields, object? Period, string Message);

public sealed record NavigatorDto(Guid Revision, DateTime CalculatedAt, string State, string OriginalRequestStatus,
    IReadOnlyList<NavigatorObstacleDto> Obstacles, string CandidateState, IReadOnlyList<NavigatorCandidateDto> Candidates,
    NavigatorResponseDto? Response = null);

/// <summary>Последний ответ клиента по текущей ревизии диагностики.</summary>
public sealed record NavigatorResponseDto(DateTime At, string Kind, string? CandidateId, long? Amount, int? Term, string? Reason, string? Comment);

public sealed record NavigatorResponseRequest(Guid Revision, string Kind, string? CandidateId, string? Reason, string? Comment);

public sealed record ScheduleRowDto(int Number, decimal Payment, decimal Principal, decimal Interest, decimal Balance);

/// <summary>Покрытие задачи: Known=false — стоимость покупки или собственные средства неизвестны (это не ноль).</summary>
public sealed record CoverageDto(bool Known, string? Reason, long? PurchaseCost, long? OwnFunds, long? Available, long? Uncovered);

/// <summary>Расчётный кандидат: прошёл все правила на текущих данных; это не оффер банка. Выбор означает запрос рассмотрения.</summary>
public sealed record NavigatorCandidateDto(
    string CandidateId, string Kind, long Amount, int Term, double AnnualRate, string ReviewMode,
    decimal RegularPayment, decimal LastPayment, decimal TotalRepayment, decimal InterestTotal,
    decimal MandatoryCosts, decimal NetDisbursement, CoverageDto Coverage, IReadOnlyList<ScheduleRowDto> Schedule);
