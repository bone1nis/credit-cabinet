using System.Security.Claims;
using CreditCabinet.Api.Common;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Auth;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

namespace CreditCabinet.Api.Composition;

public static class AuthRegistration
{
    public static IServiceCollection AddJwtAuthentication(this IServiceCollection services, IConfiguration cfg)
    {
        var auth = cfg.GetSection("Auth").Get<AuthOptions>() ?? new();

        services.AddSingleton<TokenService>();
        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
        {
            o.MapInboundClaims = false;
            o.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = auth.Issuer,
                ValidateAudience = false,
                ValidateLifetime = true,
                IssuerSigningKey = TokenService.KeyOf(auth),
                RoleClaimType = ClaimTypes.Role,
                NameClaimType = ClaimTypes.Name,
                ClockSkew = TimeSpan.FromMinutes(1),
            };
            o.Events = new JwtBearerEvents
            {
                OnChallenge = ctx =>
                {
                    ctx.HandleResponse();
                    ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    return ctx.Response.WriteAsJsonAsync(new ErrorResponse("unauthorized", "Войдите в систему."));
                },
                OnForbidden = ctx =>
                {
                    ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                    return ctx.Response.WriteAsJsonAsync(new ErrorResponse("forbidden", "Это действие недоступно для вашей роли."));
                },
            };
        });
        services.AddAuthorizationBuilder()
            .AddPolicy(AuthPolicies.Client, p => p.RequireRole(Roles.Client))
            .AddPolicy(AuthPolicies.Analyst, p => p.RequireRole(Roles.BankAnalyst))
            .AddPolicy(AuthPolicies.Any, p => p.RequireAuthenticatedUser());

        return services;
    }
}
