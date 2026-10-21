using CreditCabinet.Api.Auth;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Contracts;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Integrations;
using CreditCabinet.Api.Services;
using CreditCabinet.Domain;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Endpoints;

public static class ApiEndpoints
{
    public const string ClientPolicy = "Client";
    public const string AnalystPolicy = "Analyst";
    public const string AnyPolicy = "Any";
    public const string AnalystOrClientPolicy = AnyPolicy;

    private static readonly string DummyHash = PasswordHasher.Hash("not-a-real-password");

    public static CommandMeta MetaOf(HttpRequest request)
    {
        var raw = request.Headers.IfMatch.ToString().Trim();
        if (raw.StartsWith("W/", StringComparison.Ordinal)) raw = raw[2..];
        int? version = int.TryParse(raw.Trim('"'), out var v) ? v : null;
        var key = request.Headers["Idempotency-Key"].ToString().Trim();
        return new CommandMeta(version, key.Length == 0 ? null : key[..Math.Min(key.Length, 200)]);
    }

    public static void MapApi(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api");

        // ---------- Вход ----------

        api.MapPost("/auth/login", async (LoginRequest request, AppDbContext db, TokenService tokens, CancellationToken ct) =>
        {
            var email = (request.Email ?? "").Trim().ToLowerInvariant();
            var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);
            // Проверка пароля выполняется и для неизвестного email: ответ не выдаёт, есть ли такая учётная запись.
            var ok = PasswordHasher.Verify(request.Password ?? "", user?.PasswordHash ?? DummyHash);
            if (user is null || !ok)
                return Results.Json(new ErrorResponse("invalid_credentials", "Неверный email или пароль."), statusCode: 401);
            var (token, expires) = tokens.Issue(user);
            return Results.Ok(new LoginResponse(token, expires, ToDto(user)));
        }).AllowAnonymous().WithName("Login");

        api.MapGet("/me", async (System.Security.Claims.ClaimsPrincipal user, AppDbContext db, CancellationToken ct) =>
        {
            var found = await db.Users.FirstOrDefaultAsync(u => u.Id == user.UserId(), ct)
                        ?? throw DomainException.NotFound("Пользователь не найден.");
            return Results.Ok(ToDto(found));
        }).RequireAuthorization(AnyPolicy);

        // ---------- Справочники и подсказки ----------

        api.MapGet("/products", (LoanCatalog catalog, List<LoanProductOptions> options) =>
                Results.Ok(catalog.All.Select(p =>
                {
                    var o = options.First(x => x.Id == p.Id);
                    return ApplicationMapper.ToDto(p, o.ForText, o.Note);
                })))
            .RequireAuthorization(AnyPolicy);

        api.MapGet("/credit-policy", (IOptions<DecisionRules> rules) =>
                Results.Ok(new CreditPolicyDto(rules.Value.MaxDebtLoad)))
            .RequireAuthorization(AnyPolicy);

        api.MapGet("/companies/{inn}", async (string inn, IRegistryClient registry, CancellationToken ct) =>
        {
            var digits = ApplicationValidator.Digits(inn);
            if (digits.Length is not (10 or 12))
                throw DomainException.Validation("inn", "ИНН — 10 цифр для организации или 12 для ИП");
            var record = await registry.GetCompanyAsync(digits, ct)
                         ?? throw DomainException.NotFound("Компания с таким ИНН не найдена.");
            return Results.Ok(new CompanyInfoDto(
                CompanySource.Registry, record.Name, record.Inn, record.Ogrn, record.Director,
                ApplicationValidator.ParseDate(record.RegisteredAt)?.ToString("dd.MM.yyyy") ?? "",
                string.IsNullOrEmpty(record.OkvedName) ? record.Okved : $"{record.Okved} — {record.OkvedName}", record.Address));
        }).RequireAuthorization(ClientPolicy);

        api.MapPost("/recommend", async (RecommendRequest request, IProductRecommender recommender, LoanCatalog catalog, CancellationToken ct) =>
        {
            var text = (request.PurposeText ?? "").Trim();
            if (text.Length is < 3 or > 500) throw DomainException.Validation("purposeText", "Опишите цель в нескольких словах.");
            var r = await recommender.RecommendAsync(text, ct);
            if (catalog.Find(r.ProductCode) is null)
                throw new MlUnavailableException($"Сервис подбора вернул неизвестный продукт «{r.ProductCode}».");
            return Results.Ok(new RecommendResponse(r.ProductCode, r.Confidence, r.Reason, r.Source));
        }).RequireAuthorization(ClientPolicy);

        // ---------- Файлы ----------

        api.MapPost("/files", async (IFormFile file, System.Security.Claims.ClaimsPrincipal user, FileService files, CancellationToken ct) =>
                Results.Ok(FileService.ToDto(await files.SaveAsync(user.UserId(), file, ct))))
            .RequireAuthorization(AnyPolicy).DisableAntiforgery();

        // Только предложения для проверки клиентом: ни анкету, ни статус заявки не изменяет.
        api.MapPost("/files/{id:guid}/extract-statement", async (
            Guid id, System.Security.Claims.ClaimsPrincipal user, FileService files, IStatementExtractor extractor, CancellationToken ct) =>
        {
            var file = await files.GetAsync(id, ct);
            if (file.OwnerUserId != user.UserId()) throw DomainException.NotFound("Файл не найден.");
            await using var stream = files.Open(file);
            return Results.Ok(await extractor.ExtractAsync(stream, file.FileName, file.MimeType, ct));
        }).RequireAuthorization(ClientPolicy);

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
        }).RequireAuthorization(AnyPolicy);

        // Ссылка временная и подписана: открывается из браузера без заголовка авторизации.
        api.MapGet("/files/{id:guid}/content", async (Guid id, string? token, FileService files, TokenService tokens, CancellationToken ct) =>
        {
            if (!tokens.VerifyDownload(id, token))
                return Results.Json(new ErrorResponse("forbidden", "Ссылка недействительна или устарела."), statusCode: 403);
            var file = await files.GetAsync(id, ct);
            return Results.File(files.Open(file), file.MimeType, file.FileName);
        }).AllowAnonymous();

        // Идентификаторы генерирует сервер, в том числе на HTTP-стенде без browser crypto.
        api.MapPost("/operations", () => Results.Ok(new { id = Guid.NewGuid() }))
            .RequireAuthorization(AnyPolicy);
        api.MapPost("/client/application-identity", () => Results.Ok(new { id = Guid.NewGuid() }))
            .RequireAuthorization(ClientPolicy);

        // ---------- Заявки ----------

        api.MapGet("/client/applications", async (System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok((await apps.ListForClientAsync(user.UserId(), ct)).Select(a => ApplicationMapper.ToDto(a, user.UserId()))))
            .RequireAuthorization(ClientPolicy);

        api.MapGet("/bank/applications", async (System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok((await apps.ListForBankAsync(ct)).Select(a => ApplicationMapper.ToDto(a, user.UserId()))))
            .RequireAuthorization(AnalystPolicy);

        api.MapGet("/applications/{id:guid}", async (Guid id, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps,
            LoanCatalog catalog, IOptions<DecisionRules> decisionRules, TimeProvider clock, CancellationToken ct) =>
        {
            var app = await apps.GetAsync(id, user, ct);
            var now = clock.GetUtcNow().UtcDateTime;
            var product = catalog.Require(app.Product);
            return Results.Ok(ApplicationMapper.ToDto(app, user.UserId(),
                NavigatorEvaluation.Project(app, product, decisionRules.Value, now),
                ApplicationMapper.ToDto(ApplicationFacts.Quote(app, product, decisionRules.Value, now))));
        })
            .RequireAuthorization(AnyPolicy);

        api.MapPut("/applications/{id:guid}/draft", async (
            Guid id, DraftRequest body, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.SaveDraftAsync(id, user, body, MetaOf(request), ct), user.UserId())))
            .RequireAuthorization(ClientPolicy);

        api.MapPost("/applications/{id:guid}/submit", async (
            Guid id, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.SubmitAsync(id, user, MetaOf(request), ct), user.UserId())))
            .RequireAuthorization(ClientPolicy);

        api.MapPost("/applications/{id:guid}/documents", async (
            Guid id, ProvideDocumentsRequest body, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.ProvideDocumentsAsync(id, user, body, MetaOf(request), ct), user.UserId())))
            .RequireAuthorization(ClientPolicy);

        api.MapPost("/applications/{id:guid}/offer-response", async (
            Guid id, OfferResponseRequest body, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.RespondToOfferAsync(id, user, body.Response, MetaOf(request), ct), user.UserId())))
            .RequireAuthorization(ClientPolicy);

        api.MapPost("/applications/{id:guid}/sign", async (
            Guid id, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.SignAsync(id, user, MetaOf(request), ct), user.UserId())))
            .RequireAuthorization(ClientPolicy);

        api.MapPost("/applications/{id:guid}/decision", async (
            Guid id, DecisionRequest body, HttpRequest request, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, CancellationToken ct) =>
            Results.Ok(ApplicationMapper.ToDto(await apps.DecideAsync(id, user, body, MetaOf(request), ct), user.UserId())))
            .RequireAuthorization(AnalystPolicy);

        // Черновик решения для аналитика: строит ИИ (или правила, если ИИ недоступен). Версию заявки не меняет.
        api.MapPost("/applications/{id:guid}/ai-draft", async (
            Guid id, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, BackgroundJobs jobs, CancellationToken ct) =>
        {
            var app = await apps.GetAsync(id, user, ct);
            if (app.Status != ApplicationStatus.ManualReview)
                throw DomainException.InvalidStatus("Черновик решения нужен только для заявки в ручной проверке.");
            if (!await jobs.TryPrepareAsync(app, ct))
                throw new MlUnavailableException("Не удалось подготовить черновик решения.");
            return Results.Ok(ApplicationMapper.ToDto(app, user.UserId()));
        }).RequireAuthorization(AnalystPolicy);

        api.MapPost("/applications/{id:guid}/what-if", async (
            Guid id, WhatIfRequest body, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, InsightsService insights, CancellationToken ct) =>
            Results.Ok(await insights.WhatIfAsync(await apps.GetAsync(id, user, ct), body, ct)))
            .RequireAuthorization(AnyPolicy);

        api.MapGet("/applications/{id:guid}/advice", async (
            Guid id, System.Security.Claims.ClaimsPrincipal user, ApplicationService apps, InsightsService insights, CancellationToken ct) =>
            Results.Ok(await insights.AdviceAsync(await apps.GetAsync(id, user, ct), ct)))
            .RequireAuthorization(AnyPolicy);

        // ---------- Симулятор сотрудника банка и демо-данные ----------

        api.MapPost("/simulator/run", async (BackgroundJobs jobs, CancellationToken ct) =>
        {
            await jobs.ResumePipelineAsync(ct);
            var decided = await jobs.RunSimulatorAsync(force: true, ct);
            return Results.Ok(new SimulatorRunResponse(decided.Count, 0, decided));
        }).RequireAuthorization(AnalystPolicy);

        api.MapPost("/simulator/generate", async (GenerateRequest? body, SyntheticApplicants generator, CancellationToken ct) =>
        {
            var count = Math.Clamp(body?.Count ?? Integrations.Stubs.TestCompanies.All.Count, 1, 20);
            var created = await generator.GenerateAsync(count, ct);
            return Results.Ok(new SimulatorRunResponse(created.Count, 0, created.Select(a => $"{a.Number}: {a.Status}").ToList()));
        }).RequireAuthorization(AnalystPolicy);

        api.MapPost("/demo/reset", async (ResetRequest? body, IOptions<DemoOptions> demo, DatabaseInitializer initializer, CancellationToken ct) =>
        {
            if (!demo.Value.AllowReset)
                throw new DomainException(DomainErrorKind.Forbidden, "Сброс демонстрационных данных отключён.");
            await initializer.ResetDemoAsync(body?.EmptyClient ?? false, ct);
            return Results.NoContent();
        }).RequireAuthorization(AnyPolicy);

        app.MapGet("/health", async (AppDbContext db, CancellationToken ct) =>
            await db.Database.CanConnectAsync(ct)
                ? Results.Ok(new { status = "ok" })
                : Results.Json(new { status = "database_unavailable" }, statusCode: 503)).AllowAnonymous();
    }

    private static UserDto ToDto(User u) => new(u.Id, u.Email, u.Role, u.DisplayName, u.Subtitle, u.CompanyInn);
}

public sealed record ResetRequest(bool EmptyClient);
