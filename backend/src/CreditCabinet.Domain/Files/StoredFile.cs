namespace CreditCabinet.Domain.Files;

public sealed class StoredFile
{
    public Guid Id { get; init; }
    public Guid OwnerUserId { get; init; }
    public string FileName { get; init; } = "";
    public long Size { get; init; }
    public string MimeType { get; init; } = "";
    public string StoragePath { get; init; } = "";
    public DateTime UploadedAt { get; init; }
}
