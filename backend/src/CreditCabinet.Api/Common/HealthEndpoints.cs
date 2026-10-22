using CreditCabinet.Api.Data;

namespace CreditCabinet.Api.Common;

public static class HealthEndpoints
{
    public static IEndpointRouteBuilder MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        // Готовность сервиса в API: проверяет и доступность БД. Без авторизации, данных не отдаёт.
        app.MapGroup("/api").MapHealthChecks("/health").AllowAnonymous();

        app.MapGet("/health", async (AppDbContext db, CancellationToken ct) =>
            await db.Database.CanConnectAsync(ct)
                ? Results.Ok(new HealthResponse("ok"))
                : Results.Json(new HealthResponse("database_unavailable"), statusCode: 503)).AllowAnonymous();
        return app;
    }
}
