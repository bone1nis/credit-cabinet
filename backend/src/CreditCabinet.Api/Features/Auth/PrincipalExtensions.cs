using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Api.Features.Auth;

public static class PrincipalExtensions
{
    public static Guid UserId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue(JwtRegisteredClaimNames.Sub), out var id)
            ? id
            : throw new DomainException(DomainErrorKind.Forbidden, "Нужна авторизация.");

    public static bool IsAnalyst(this ClaimsPrincipal user) => user.IsInRole(Roles.BankAnalyst);
}
