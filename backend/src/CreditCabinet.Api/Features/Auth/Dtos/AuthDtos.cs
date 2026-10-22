using CreditCabinet.Domain.Users;

namespace CreditCabinet.Api.Features.Auth.Dtos;

public sealed record LoginRequest(string Email, string Password);

public sealed record UserDto(Guid Id, string Email, UserRole Role, string DisplayName, string Subtitle, string? CompanyInn);

public sealed record LoginResponse(string AccessToken, DateTime ExpiresAt, UserDto User);
