using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Data.Seeding;

namespace CreditCabinet.Api.Composition;

public static class WebApplicationExtensions
{
    /// <summary>Демо-учётки из репозитория допустимы для публичного демо с синтетикой, но не для реальных данных: напоминаем при старте.</summary>
    public static WebApplication WarnAboutDemoCredentials(this WebApplication app)
    {
        var auth = app.Configuration.GetSection("Auth").Get<AuthOptions>() ?? new();
        if (app.Environment.IsProduction() && auth.Users.Any(u => u.Password is "client-demo" or "analyst-demo"))
            app.Logger.LogWarning("В Production используются демонстрационные пароли из репозитория. Для реальных данных задайте Auth__Users__N__Password и Auth__JwtKey.");
        return app;
    }

    public static async Task InitializeDatabaseAsync(this WebApplication app)
    {
        using var scope = app.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<DatabaseInitializer>().InitializeAsync();
    }

    public static WebApplication UseAppPipeline(this WebApplication app)
    {
        app.UseForwardedHeaders();
        app.UseExceptionHandler();
        app.UseRateLimiter();
        app.UseCors();
        app.UseAuthentication();
        app.UseAuthorization();
        return app;
    }
}
