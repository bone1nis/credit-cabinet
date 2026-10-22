namespace CreditCabinet.Domain.Users;

public sealed class User
{
    public Guid Id { get; init; }
    public string Email { get; init; } = "";
    public string PasswordHash { get; init; } = "";
    public UserRole Role { get; init; }
    public string DisplayName { get; init; } = "";
    public string Subtitle { get; init; } = "";
    public string? CompanyInn { get; init; }
}
