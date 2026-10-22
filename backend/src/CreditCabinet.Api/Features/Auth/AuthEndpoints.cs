using CreditCabinet.Api.Common;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Features.Auth.Dtos;
using CreditCabinet.Domain.Common;
using Microsoft.EntityFrameworkCore;

namespace CreditCabinet.Api.Features.Auth;

public static class AuthEndpoints
{
    private static readonly string DummyHash = PasswordHasher.Hash("not-a-real-password");

    public static RouteGroupBuilder MapAuthEndpoints(this RouteGroupBuilder api)
    {
        api.MapPost("/auth/login", async (LoginRequest request, AppDbContext db, TokenService tokens, CancellationToken ct) =>
        {
            var email = (request.Email ?? "").Trim().ToLowerInvariant();
            var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);
            // Проверка пароля выполняется и для неизвестного email: ответ не выдаёт, есть ли такая учётная запись.
            var ok = PasswordHasher.Verify(request.Password ?? "", user?.PasswordHash ?? DummyHash);
            if (user is null || !ok)
                return Results.Json(new ErrorResponse("invalid_credentials", "Неверный email или пароль."), statusCode: 401);
            var (token, expires) = tokens.Issue(user);
            return Results.Ok(new LoginResponse(token, expires, AuthMapper.ToDto(user)));
        }).AllowAnonymous().RequireRateLimiting(AuthPolicies.LoginLimit).WithName("Login");

        api.MapGet("/me", async (System.Security.Claims.ClaimsPrincipal user, AppDbContext db, CancellationToken ct) =>
        {
            var found = await db.Users.FirstOrDefaultAsync(u => u.Id == user.UserId(), ct)
                        ?? throw DomainException.NotFound("Пользователь не найден.");
            return Results.Ok(AuthMapper.ToDto(found));
        }).RequireAuthorization(AuthPolicies.Any);

        return api;
    }
}
