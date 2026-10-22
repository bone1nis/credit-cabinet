namespace CreditCabinet.Domain.Applications;

public sealed record CompanyInfo
{
    public CompanySource Source { get; init; }
    public string Name { get; init; } = "";
    public string Inn { get; init; } = "";
    public string? Ogrn { get; init; }
    public string? Director { get; init; }
    /// <summary>ДД.ММ.ГГГГ, как в анкете.</summary>
    public string RegisteredAt { get; init; } = "";
    public string Okved { get; init; } = "";
    public string Address { get; init; } = "";
}
