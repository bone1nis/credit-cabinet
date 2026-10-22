using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Decisioning;

namespace CreditCabinet.Api.Features.Applications.Mapping;

public static class NavigatorMapper
{
    /// <summary>Диагностика заявки в формате контракта; null — проверка ещё не выполнялась.</summary>
    public static NavigatorDto? Project(LoanApplication app, LoanProduct product, DecisionRules rules, DateTime now) =>
        NavigatorEvaluation.Evaluate(app, product, rules, now) is { } view ? ToDto(view) : null;

    public static NavigatorDto ToDto(NavigatorView v) => new(
        v.Revision, v.CalculatedAt, v.Current ? "current" : "stale", v.OriginalRequestStatus,
        v.Obstacles.Select(f => new NavigatorObstacleDto(f.Code, f.Category, f.Confirmation, f.Fields, null, f.Message)).ToList(),
        v.CandidateState, v.Candidates.Select(ToDto).ToList(),
        v.Response is { } r ? new NavigatorResponseDto(r.At, r.Kind, r.CandidateId, r.Amount, r.Term, r.Reason, r.Comment) : null);

    public static NavigatorCandidateDto ToDto(CandidateView c)
    {
        const decimal mandatoryCosts = 0m; // в демонстрационных продуктах нет комиссий и обязательных услуг
        var s = c.Schedule;
        return new(c.CandidateId, c.Kind, c.Amount, c.Term, c.Rate, "analyst",
            s.RegularPayment, s.LastPayment, s.TotalRepayment, s.InterestTotal,
            mandatoryCosts, c.Amount - mandatoryCosts, ToDto(c.Coverage),
            s.Rows.Select(r => new ScheduleRowDto(r.Number, r.Payment, r.Principal, r.Interest, r.Balance)).ToList());
    }

    public static CoverageDto ToDto(CoverageResult c) => new(c.Known, c.Reason, c.PurchaseCost, c.OwnFunds, c.Available, c.Uncovered);
}
