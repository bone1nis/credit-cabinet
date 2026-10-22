namespace CreditCabinet.Api.Composition;

public static class SwaggerPage
{
    public static IEndpointRouteBuilder MapSwaggerPage(this IEndpointRouteBuilder app)
    {
        app.MapGet("/swagger", () => Results.Content(Html, "text/html; charset=utf-8")).AllowAnonymous();
        return app;
    }

    private const string Html = """
        <!doctype html>
        <html lang="ru"><head><meta charset="utf-8"><title>Кредитный кабинет — API</title>
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui.css"></head>
        <body><div id="ui"></div>
        <script src="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
        <script>window.ui = SwaggerUIBundle({ url: '/openapi/v1.json', dom_id: '#ui' });</script>
        </body></html>
        """;
}
