using CreditCabinet.Api.Composition;

var builder = WebApplication.CreateBuilder(args);

builder.Services
    .AddAppOptions(builder.Configuration, builder.Environment)
    .AddPersistence(builder.Configuration)
    .AddJwtAuthentication(builder.Configuration)
    .AddIntegrations(builder.Configuration)
    .AddApplicationServices()
    .AddHostingPolicies(builder.Configuration);

var app = builder.Build();

app.WarnAboutDemoCredentials();
await app.InitializeDatabaseAsync();

app.UseAppPipeline();
app.MapApi();
app.MapOpenApi();
app.MapSwaggerPage();

app.Run();

/// <summary>Нужна для WebApplicationFactory в интеграционных тестах.</summary>
public partial class Program;
