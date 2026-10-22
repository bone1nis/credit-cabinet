using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Applications;

/// <summary>Разрешены только переходы из модели процесса; всё остальное — ошибка.</summary>
public static class StatusMachine
{
    private static readonly Dictionary<ApplicationStatus, ApplicationStatus[]> Allowed = new()
    {
        [ApplicationStatus.Draft] = [ApplicationStatus.Submitted],
        [ApplicationStatus.Submitted] = [ApplicationStatus.Completeness],
        [ApplicationStatus.Completeness] = [ApplicationStatus.NeedDocs, ApplicationStatus.Enrichment],
        [ApplicationStatus.NeedDocs] = [ApplicationStatus.Completeness, ApplicationStatus.ManualReview],
        [ApplicationStatus.Enrichment] = [ApplicationStatus.Scoring],
        [ApplicationStatus.Scoring] = [ApplicationStatus.Decision],
        [ApplicationStatus.Decision] =
        [
            ApplicationStatus.Approved,
            ApplicationStatus.CounterOffer,
            ApplicationStatus.ManualReview,
            ApplicationStatus.Declined,
        ],
        [ApplicationStatus.ManualReview] =
        [
            ApplicationStatus.Approved,
            ApplicationStatus.CounterOffer,
            ApplicationStatus.Declined,
            ApplicationStatus.NeedDocs,
        ],
        [ApplicationStatus.Approved] = [ApplicationStatus.Signing, ApplicationStatus.Closed],
        [ApplicationStatus.CounterOffer] = [ApplicationStatus.Signing, ApplicationStatus.Closed],
        [ApplicationStatus.Signing] = [ApplicationStatus.Issued],
        [ApplicationStatus.Declined] = [],
        [ApplicationStatus.Issued] = [],
        [ApplicationStatus.Closed] = [],
    };

    public static IReadOnlyDictionary<ApplicationStatus, ApplicationStatus[]> Transitions => Allowed;

    public static bool CanMove(ApplicationStatus from, ApplicationStatus to) => Allowed[from].Contains(to);

    public static void EnsureMove(ApplicationStatus from, ApplicationStatus to)
    {
        if (!CanMove(from, to))
            throw DomainException.InvalidStatus($"Переход «{from}» → «{to}» не предусмотрен моделью процесса.");
    }

    /// <summary>Этапы, которые проходит система без участия человека.</summary>
    public static bool IsSystemStage(ApplicationStatus status) =>
        status is ApplicationStatus.Submitted
            or ApplicationStatus.Completeness
            or ApplicationStatus.Enrichment
            or ApplicationStatus.Scoring
            or ApplicationStatus.Decision;

    public static bool IsFinal(ApplicationStatus status) => Allowed[status].Length == 0;
}
