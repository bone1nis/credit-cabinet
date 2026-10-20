using CreditCabinet.Api.Contracts;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Services;
using CreditCabinet.Domain;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;

namespace CreditCabinet.Api.Endpoints;

/// <summary>Единый формат ошибок: { code, message, fields? } — текст сообщения готов для показа пользователю.</summary>
public sealed class ApiExceptionHandler(ILogger<ApiExceptionHandler> log) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken ct)
    {
        var (status, body) = Map(exception);
        if (status >= 500) log.LogError(exception, "Необработанная ошибка {Method} {Path}", context.Request.Method, context.Request.Path);
        context.Response.StatusCode = status;
        await context.Response.WriteAsJsonAsync(body, ct);
        return true;
    }

    public static (int Status, ErrorResponse Body) Map(Exception exception) => exception switch
    {
        DomainException e => e.Kind switch
        {
            DomainErrorKind.Validation => (400, new ErrorResponse("validation_failed", e.Message, e.Fields)),
            DomainErrorKind.NotFound => (404, new ErrorResponse("not_found", e.Message)),
            DomainErrorKind.VersionConflict => (409, new ErrorResponse("version_conflict", e.Message)),
            DomainErrorKind.InvalidStatus => (409, new ErrorResponse("invalid_status", e.Message)),
            DomainErrorKind.OfferExpired => (422, new ErrorResponse("offer_expired", e.Message)),
            DomainErrorKind.Forbidden => (403, new ErrorResponse("forbidden", e.Message)),
            _ => (400, new ErrorResponse("bad_request", e.Message)),
        },
        ApiException e => (e.Status, new ErrorResponse(e.Code, e.Message)),
        DbUpdateConcurrencyException => (409, new ErrorResponse("version_conflict",
            "Заявка изменилась в другой вкладке. Данные обновлены — повторите действие.")),
        MlUnavailableException => (503, new ErrorResponse("service_unavailable",
            "Внешний сервис временно недоступен. Повторите действие позже.")),
        BadHttpRequestException e => (e.StatusCode, new ErrorResponse("bad_request", "Некорректный запрос.")),
        System.Text.Json.JsonException => (400, new ErrorResponse("bad_request", "Некорректный запрос.")),
        _ => (500, new ErrorResponse("internal_error", "Внутренняя ошибка сервера. Повторите действие позже.")),
    };
}
