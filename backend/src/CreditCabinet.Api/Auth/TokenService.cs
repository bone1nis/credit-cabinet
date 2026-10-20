using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Domain;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace CreditCabinet.Api.Auth;

public static class Roles
{
    public const string Client = "client";
    public const string BankAnalyst = "bank_analyst";
    public static string Of(UserRole role) => Snake.Name(role);
}

public sealed class TokenService(IOptions<AuthOptions> options, TimeProvider clock)
{
    private readonly AuthOptions _options = options.Value;

    public SymmetricSecurityKey Key => KeyOf(_options);

    public static SymmetricSecurityKey KeyOf(AuthOptions options) => new(Encoding.UTF8.GetBytes(options.JwtKey));

    public (string Token, DateTime ExpiresAt) Issue(User user)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var expires = now.AddHours(_options.TokenHours);
        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new Claim(JwtRegisteredClaimNames.Email, user.Email),
            new Claim(ClaimTypes.Role, Roles.Of(user.Role)),
            new Claim(ClaimTypes.Name, user.DisplayName),
            // Как подписывается автор действия в истории заявки.
            new Claim("actor", user.Role == UserRole.Client ? "Клиент" : $"{user.DisplayName}, {user.Subtitle.ToLowerInvariant()}"),
        };
        var token = new JwtSecurityToken(
            _options.Issuer, null, claims, now, expires,
            new SigningCredentials(Key, SecurityAlgorithms.HmacSha256));
        return (new JwtSecurityTokenHandler().WriteToken(token), expires);
    }

    /// <summary>Подписанная ссылка на скачивание: токен = срок.подпись, привязан к файлу.</summary>
    public string SignDownload(Guid fileId, int minutes)
    {
        var expires = clock.GetUtcNow().AddMinutes(minutes).ToUnixTimeSeconds();
        return $"{expires}.{Signature(fileId, expires)}";
    }

    public bool VerifyDownload(Guid fileId, string? token)
    {
        var parts = token?.Split('.');
        if (parts is not { Length: 2 } || !long.TryParse(parts[0], out var expires)) return false;
        if (expires < clock.GetUtcNow().ToUnixTimeSeconds()) return false;
        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(parts[1]), Encoding.UTF8.GetBytes(Signature(fileId, expires)));
    }

    private string Signature(Guid fileId, long expires)
    {
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(_options.JwtKey));
        return Convert.ToHexString(hmac.ComputeHash(Encoding.UTF8.GetBytes($"download:{fileId}:{expires}")));
    }
}

public static class PrincipalExtensions
{
    public static Guid UserId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue(JwtRegisteredClaimNames.Sub), out var id)
            ? id
            : throw new DomainException(DomainErrorKind.Forbidden, "Нужна авторизация.");

    public static bool IsAnalyst(this ClaimsPrincipal user) => user.IsInRole(Roles.BankAnalyst);
}
