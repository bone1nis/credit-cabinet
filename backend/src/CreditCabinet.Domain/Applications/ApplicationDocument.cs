namespace CreditCabinet.Domain.Applications;

public sealed record ApplicationDocument
{
    public DocumentKey Key { get; init; }
    public Guid Id { get; init; }
    public string Name { get; init; } = "";
    public long Size { get; init; }
    public string MimeType { get; init; } = "";
    public DateTime UploadedAt { get; init; }
    public AttachmentOrigin Origin { get; init; }
    /// <summary>Демонстрационное имя без содержимого файла.</summary>
    public bool Demo { get; init; }
}
