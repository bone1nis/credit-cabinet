using CreditCabinet.Api.Common;
using CreditCabinet.Api.Features.Applications;
using CreditCabinet.Api.Features.Auth;
using CreditCabinet.Api.Features.Catalog;
using CreditCabinet.Api.Features.Cashflow;
using CreditCabinet.Api.Features.Chat;
using CreditCabinet.Api.Features.Demo;
using CreditCabinet.Api.Features.Files;

namespace CreditCabinet.Api.Composition;

public static class ApiRoutes
{
    /// <summary>Подключает все маршруты API: каждая фича описывает свои эндпоинты в своей папке.</summary>
    public static void MapApi(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api");
        api.MapAuthEndpoints()
            .MapCatalogEndpoints()
            .MapCashflowEndpoints()
            .MapChatEndpoints()
            .MapFileEndpoints()
            .MapApplicationEndpoints()
            .MapDemoEndpoints();
        app.MapHealthEndpoints();
    }
}
