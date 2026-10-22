namespace CreditCabinet.Api.Configuration;

public sealed class AuthOptions
{
    /// <summary>Ключ подписи токенов. Значение по умолчанию — только для демо: в Production задайте своё (Auth__JwtKey).</summary>
    public string JwtKey { get; set; } = DefaultKey;
    public const string DefaultKey = "demo-only-key-change-me-in-production-0123456789";
    public string Issuer { get; set; } = "credit-cabinet";
    public int TokenHours { get; set; } = 12;
    public List<SeedUser> Users { get; set; } = [];
}
