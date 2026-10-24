using CreditCabinet.Api.Common;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Auth;
using CreditCabinet.Api.Features.Files.Dtos;
using CreditCabinet.Api.Integrations.AccountStatements;
using CreditCabinet.Api.Integrations.Statements;
using CreditCabinet.Domain.Common;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Files;

public static class FileEndpoints
{
    public static RouteGroupBuilder MapFileEndpoints(this RouteGroupBuilder api)
    {
        api.MapPost("/files", async (IFormFile file, System.Security.Claims.ClaimsPrincipal user, FileService files, CancellationToken ct) =>
                Results.Ok(FileMapper.ToDto(await files.SaveAsync(user.UserId(), file, ct))))
            .RequireAuthorization(AuthPolicies.Any).DisableAntiforgery();

        // Вставленный текст выписки сохраняется как обычный файл выписки (UTF-8) и дальше идёт тем же путём, что и загруженный.
        api.MapPost("/files/statement-text", async (StatementTextRequest body, System.Security.Claims.ClaimsPrincipal user, FileService files, CancellationToken ct) =>
                Results.Ok(FileMapper.ToDto(await files.SaveStatementTextAsync(user.UserId(), body.Text, ct))))
            .RequireAuthorization(AuthPolicies.Client)
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(32 * 1024 * 1024));

        // Обороты по счёту в Альфа-Банке по ИНН из анкеты заявки: сохраняются как файл выписки (origin bank_turnover) и дальше идут тем же путём.
        api.MapPost("/applications/{id:guid}/account-turnover", async (Guid id, System.Security.Claims.ClaimsPrincipal user,
            Applications.ApplicationService apps, IAccountStatementClient turnover, FileService files, CancellationToken ct) =>
        {
            var app = await apps.GetAsync(id, user, ct);
            var bytes = string.IsNullOrEmpty(app.Form.Inn) ? null : await turnover.FetchAsync(app.Form.Inn, ct);
            if (bytes is null)
                throw new ApiException(404, "turnover_unavailable", "Обороты по счёту в Альфа-Банке для этой компании недоступны. Загрузите файл выписки в формате 1С или вставьте её текст.");
            var stored = await files.SaveStatementBytesAsync(user.UserId(), "Обороты_по_счёту_Альфа-Банк.txt", bytes, ct);
            return Results.Ok(FileMapper.ToDto(stored) with { Origin = CreditCabinet.Domain.Applications.AttachmentOrigin.BankTurnover });
        }).RequireAuthorization(AuthPolicies.Client);

        // Только предложения для проверки клиентом: ни анкету, ни статус заявки не изменяет.
        api.MapPost("/files/{id:guid}/extract-statement", async (
            Guid id, System.Security.Claims.ClaimsPrincipal user, FileService files, IStatementExtractor extractor, CancellationToken ct) =>
        {
            var file = await files.GetAsync(id, ct);
            if (file.OwnerUserId != user.UserId()) throw DomainException.NotFound("Файл не найден.");
            await using var stream = files.Open(file);
            return Results.Ok(FileMapper.ToDto(await extractor.ExtractAsync(stream, file.FileName, file.MimeType, ct)));
        }).RequireAuthorization(AuthPolicies.Client);

        api.MapGet("/files/{id:guid}/download-url", async (
            Guid id, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, FileService files,
            TokenService tokens, IOptions<StorageOptions> storage, CancellationToken ct) =>
        {
            var file = await files.GetAsync(id, ct);
            var allowed = user.IsAnalyst()
                ? await files.IsAttachedToSubmittedApplicationAsync(id, ct)
                : file.OwnerUserId == user.UserId();
            if (!allowed) throw DomainException.NotFound("Файл не найден.");
            var token = tokens.SignDownload(id, storage.Value.DownloadLinkMinutes);
            var url = $"{request.Scheme}://{request.Host}/api/files/{id}/content?token={Uri.EscapeDataString(token)}";
            return Results.Ok(new DownloadUrlResponse(url));
        }).RequireAuthorization(AuthPolicies.Any);

        // Ссылка временная и подписана: открывается из браузера без заголовка авторизации.
        api.MapGet("/files/{id:guid}/content", async (Guid id, string? token, FileService files, TokenService tokens, CancellationToken ct) =>
        {
            if (!tokens.VerifyDownload(id, token))
                return Results.Json(new ErrorResponse("forbidden", "Ссылка недействительна или устарела."), statusCode: 403);
            var file = await files.GetAsync(id, ct);
            return Results.File(files.Open(file), file.MimeType, file.FileName);
        }).AllowAnonymous();

        return api;
    }
}
