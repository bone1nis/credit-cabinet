using CreditCabinet.Api.Features.Auth.Dtos;
using CreditCabinet.Domain.Users;

namespace CreditCabinet.Api.Features.Auth;

public static class AuthMapper
{
    public static UserDto ToDto(User u) => new(u.Id, u.Email, u.Role, u.DisplayName, u.Subtitle, u.CompanyInn);
}
