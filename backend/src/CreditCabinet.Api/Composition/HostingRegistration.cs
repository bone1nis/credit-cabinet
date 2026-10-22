using System.Threading.RateLimiting;
using CreditCabinet.Api.Common;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Features.Auth;
using Microsoft.AspNetCore.HttpOverrides;

namespace CreditCabinet.Api.Composition;

public static class HostingRegistration
{
    /// <summary>CORS, заголовки за прокси, ограничение частоты входа, проверки состояния, обработка ошибок и OpenAPI.</summary>
    public static IServiceCollection AddHostingPolicies(this IServiceCollection services, IConfiguration cfg)
    {
        var cors = cfg.GetSection("Cors").Get<CorsOptions>() ?? new();
        services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins([.. cors.Origins]).AllowAnyHeader().AllowAnyMethod()));

        // За nginx клиентский адрес приходит в X-Forwarded-For: без него все пользователи выглядели бы одним адресом.
        services.Configure<ForwardedHeadersOptions>(o =>
        {
            o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            o.KnownNetworks.Clear();
            o.KnownProxies.Clear();
        });

        // Вход ограничен по адресу: перебор паролей упирается в лимит.
        var loginPerMinute = cfg.GetValue("RateLimit:LoginPerMinute", 20);
        services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            o.AddPolicy(AuthPolicies.LoginLimit, ctx => RateLimitPartition.GetFixedWindowLimiter(
                ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = loginPerMinute, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            o.OnRejected = (ctx, ct) => new ValueTask(ctx.HttpContext.Response.WriteAsJsonAsync(
                new ErrorResponse("too_many_requests", "Слишком много попыток входа. Повторите через минуту."), ct));
        });

        services.AddHealthChecks().AddDbContextCheck<AppDbContext>("database");

        services.AddExceptionHandler<ApiExceptionHandler>();
        services.AddProblemDetails();
        services.AddOpenApi();

        return services;
    }
}
