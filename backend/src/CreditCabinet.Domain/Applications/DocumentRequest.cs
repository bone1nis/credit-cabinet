namespace CreditCabinet.Domain.Applications;

public sealed class DocumentRequest
{
    public List<DocumentKey> Documents { get; init; } = [];
    public string Comment { get; init; } = "";
    public DateTime RequestedAt { get; init; }
    /// <summary>Куда вернуть заявку, когда клиент загрузит документы.</summary>
    public ApplicationStatus ReturnTo { get; init; } = ApplicationStatus.ManualReview;
}
