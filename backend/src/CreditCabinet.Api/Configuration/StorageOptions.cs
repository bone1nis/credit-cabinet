namespace CreditCabinet.Api.Configuration;

public sealed class StorageOptions
{
    public string Path { get; set; } = "data/files";
    public long MaxFileBytes { get; set; } = 20 * 1024 * 1024;
    public int DownloadLinkMinutes { get; set; } = 10;
}
