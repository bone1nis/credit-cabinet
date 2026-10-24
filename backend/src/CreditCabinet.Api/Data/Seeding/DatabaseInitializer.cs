using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Applications;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Features.Auth;
using CreditCabinet.Api.Integrations.Scoring;
using CreditCabinet.Api.Integrations.Stubs;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Pricing;
using CreditCabinet.Domain.Risk;
using CreditCabinet.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Data.Seeding;

/// <summary>Создание схемы, тестовые учётные записи и демонстрационные данные.</summary>
public sealed class DatabaseInitializer(
    AppDbContext db,
    LoanCatalog catalog,
    IOptions<AuthOptions> auth,
    IOptions<DemoOptions> demo,
    TimeProvider clock,
    EnrichmentSource enrichment,
    IScoringClient scoring,
    IOptions<DecisionRules> rules,
    ILogger<DatabaseInitializer> log)
{
    public async Task InitializeAsync(CancellationToken ct = default)
    {
        // PostgreSQL в docker-compose может подняться позже backend — ждём его.
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await PrepareSchemaAsync(ct);
                break;
            }
            catch (Exception e) when (attempt < 15 && e is not OperationCanceledException)
            {
                log.LogWarning("База данных пока недоступна (попытка {Attempt}): {Message}", attempt, e.Message);
                await Task.Delay(TimeSpan.FromSeconds(2), ct);
            }
        }

        await SeedUsersAsync(ct);
        if (demo.Value.SeedDemoData && !await db.Applications.AnyAsync(ct))
            await SeedDemoApplicationsAsync(ct);
    }

    /// <summary>
    /// PostgreSQL ведётся миграциями EF Core (Data/Migrations), они применяются при старте.
    /// Sqlite (локальный запуск и тесты) создаётся из модели.
    /// </summary>
    private async Task PrepareSchemaAsync(CancellationToken ct)
    {
        if (!db.Database.IsNpgsql())
        {
            await db.Database.EnsureCreatedAsync(ct);
            return;
        }
        await BaselineLegacyDatabaseAsync(ct);
        await db.Database.MigrateAsync(ct);
    }

    /// <summary>
    /// База, созданная раньше через EnsureCreated, не имеет истории миграций. Приводим её к начальной миграции:
    /// идемпотентно добавляем колонку, появившуюся после создания таких баз, и записываем начальную миграцию как применённую.
    /// Для новой базы и для базы с историей ничего не делает.
    /// </summary>
    private async Task BaselineLegacyDatabaseAsync(CancellationToken ct)
    {
        var initial = db.Database.GetMigrations().FirstOrDefault();
        if (initial is null) return;
        var version = (typeof(DbContext).Assembly
                .GetCustomAttributes(typeof(System.Reflection.AssemblyInformationalVersionAttribute), false)
                .OfType<System.Reflection.AssemblyInformationalVersionAttribute>().FirstOrDefault()?.InformationalVersion ?? "10.0.0")
            .Split('+')[0];
        // Значения — константы из кода, не пользовательский ввод.
        var sql = "DO $baseline$ BEGIN "
            + "IF to_regclass('\"Applications\"') IS NOT NULL AND to_regclass('\"__EFMigrationsHistory\"') IS NULL THEN "
            + "ALTER TABLE \"Applications\" ADD COLUMN IF NOT EXISTS \"Navigator\" text NULL; "
            + "CREATE TABLE \"__EFMigrationsHistory\" (\"MigrationId\" character varying(150) NOT NULL, "
            + "\"ProductVersion\" character varying(32) NOT NULL, CONSTRAINT \"PK___EFMigrationsHistory\" PRIMARY KEY (\"MigrationId\")); "
            + $"INSERT INTO \"__EFMigrationsHistory\" (\"MigrationId\", \"ProductVersion\") VALUES ('{initial}', '{version}'); "
            + "END IF; END $baseline$;";
        await db.Database.ExecuteSqlRawAsync(sql, ct);
    }

    /// <summary>Сброс демонстрационных данных к исходным. Учётные записи остаются.</summary>
    public async Task ResetDemoAsync(bool emptyClient, CancellationToken ct = default)
    {
        await db.Operations.ExecuteDeleteAsync(ct);
        await db.Applications.ExecuteDeleteAsync(ct);
        var files = await db.Files.ToListAsync(ct);
        foreach (var f in files)
        {
            try { File.Delete(f.StoragePath); }
            catch (IOException) { /* файл уже удалён или занят — не мешает сбросу */ }
        }
        await db.Files.ExecuteDeleteAsync(ct);
        db.ChangeTracker.Clear();
        await SeedDemoApplicationsAsync(ct, emptyClient);
    }

    private async Task SeedUsersAsync(CancellationToken ct)
    {
        foreach (var seed in auth.Value.Users)
        {
            if (!Snake.TryParse<UserRole>(seed.Role, out var role))
                throw new InvalidOperationException($"Auth:Users: неизвестная роль «{seed.Role}» у {seed.Email} (допустимо: client, bank_analyst).");
            if (string.IsNullOrWhiteSpace(seed.Email) || seed.Password.Length < 6)
                throw new InvalidOperationException($"Auth:Users: у «{seed.Email}» не задан email или пароль короче 6 символов.");
            var email = seed.Email.Trim().ToLowerInvariant();
            if (await db.Users.AnyAsync(u => u.Email == email, ct)) continue;
            db.Users.Add(new User
            {
                Id = Guid.NewGuid(), Email = email, PasswordHash = PasswordHasher.Hash(seed.Password), Role = role,
                DisplayName = seed.DisplayName, Subtitle = seed.Subtitle, CompanyInn = seed.CompanyInn,
            });
        }
        await db.SaveChangesAsync(ct);
    }

    private static CompanyInfo CompanyOf(TestCompany c, DateTime now) => new()
    {
        Source = CompanySource.Registry, Name = c.Name, Inn = c.Inn, Ogrn = c.Ogrn, Director = c.Director,
        RegisteredAt = c.RegisteredAt(now).ToString("dd.MM.yyyy"),
        Okved = $"{c.Okved} — {c.OkvedName}", Address = c.Address,
    };

    public static ApplicationForm FormOf(TestCompany c, CompanyInfo company) => new()
    {
        Amount = c.Amount, Term = c.Term, Purpose = c.Purpose, What = c.What, Inn = c.Inn, Company = company,
        ContactName = c.Director, Position = c.Position, Phone = c.Phone,
        Revenue = c.Revenue, Expenses = c.Expenses, Debt = c.Debt, Payments = c.MonthlyPayments, Consent = true,
    };

    /// <summary>
    /// Заявка проходит те же этапы, что и при обычной подаче, но с историческими метками времени (параметр `now` методов домена):
    /// черновик → отправка → проверка полноты → реестр и БКИ → оценка → решение правил → при необходимости ручная проверка.
    /// Документы приложены как при подаче. Результат решения применяется как в конвейере; сотрудник (если нужен) действует отдельно.
    /// </summary>
    private async Task<(LoanApplication App, LoanProduct Product, DateTime DecidedAt, RateQuote Quote)> RunStagesAsync(
        TestCompany c, ApplicationForm form, Guid? ownerId, string number, int seq, DateTime at, bool withNavigator, CancellationToken ct)
    {
        var product = catalog.Require(c.Product);
        var documents = product.RequiredDocuments.Select(key => new ApplicationDocument
        {
            Key = key, Id = Guid.NewGuid(), Name = $"{key}-{c.Inn}.pdf", Size = 250_000, MimeType = "application/pdf",
            UploadedAt = at.AddMinutes(-4), Origin = AttachmentOrigin.Application, Demo = true,
        }).ToList();

        var app = LoanApplication.CreateDraft(Guid.NewGuid(), seq, number, ownerId, product, null, at.AddMinutes(-25));
        app.SaveDraft(new DraftPayload(product.Id, form, documents, 5, 5), catalog, at.AddMinutes(-3));
        app.Submit(catalog, at);
        app.Advance(ApplicationStatus.Completeness, LoanApplication.SystemActor, "Проверка полноты заявки", at.AddSeconds(2));
        app.Advance(ApplicationStatus.Enrichment, LoanApplication.SystemActor, "Проверка полноты пройдена: поля и документы на месте", at.AddSeconds(4));
        var enriched = await enrichment.FetchAsync(app, at.AddSeconds(6), ct);
        app.SetEnrichment(enriched);
        var text = "Получены данные "
                   + (enriched.Registry is null ? "реестра: сведения о компании не подтверждены" : "ЕГРЮЛ")
                   + " и " + (enriched.CreditHistory is null ? "кредитной истории: сведения не подтверждены" : "кредитной истории");
        app.Advance(ApplicationStatus.Scoring, LoanApplication.SystemActor, text, at.AddSeconds(6));

        var request = ApplicationFacts.BuildScoreRequest(app, at.AddSeconds(8));
        var snapshot = request is null ? null : await scoring.ScoreAsync(request, ct);
        app.SetScoring(snapshot);
        var risk = snapshot?.RiskLevel switch { RiskLevel.Low => "низкий риск", RiskLevel.Medium => "средний риск", _ => "высокий риск" };
        app.Advance(ApplicationStatus.Decision, ApplicationPipeline.ScoringActor,
            snapshot is null ? "Скоринг пропущен: недостаточно исходных данных для оценки риска" : $"Оценка риска: {snapshot.Score} из 100, {risk}", at.AddSeconds(8));

        var decidedAt = at.AddSeconds(10);
        var input = ApplicationFacts.BuildDecisionInput(app, product, snapshot, decidedAt, rules: rules.Value);
        var result = DecisionEngine.Decide(input, rules.Value);
        // Проверка вариантов (Навигатор) считается на текущую дату, чтобы снимок сразу был актуален.
        if (withNavigator)
            app.SetNavigator(await NavigatorEvaluation.CaptureWithCandidateChecksAsync(app, product, rules.Value, scoring, clock.GetUtcNow().UtcDateTime, ct));
        app.SetDecisionTrace(result.Trace);
        var quote = ApplicationFacts.Quote(app, product, rules.Value, decidedAt);
        if (result.Outcome is null)
        {
            var last = result.Trace[^1];
            app.Advance(ApplicationStatus.ManualReview, ApplicationPipeline.RulesActor,
                $"Направлена специалисту: {(last.Length > 0 ? char.ToLowerInvariant(last[0]) + last[1..] : last)}", decidedAt);
        }
        else app.ApplyOutcome(result.Outcome, ApplicationPipeline.RulesActor, rules.Value, decidedAt, quote);
        return (app, product, decidedAt, quote);
    }

    /// <summary>Исторический кредит клиента (экспресс, март 2025): подача, решение, принятие, подпись и выдача — с датами 2025 года.</summary>
    private async Task<LoanApplication> BuildIssuedLoanAsync(Guid ownerId, int seq, CancellationToken ct)
    {
        var c = TestCompanies.Find("7701234567")!;
        var at = new DateTime(2025, 3, 14, 9, 0, 0, DateTimeKind.Utc);
        var form = FormOf(c, CompanyOf(c, at)) with { Amount = 1_200_000, Term = 24, Purpose = "Текущие расходы бизнеса" };
        var (app, _, decidedAt, quote) = await RunStagesAsync(c with { Product = "express" }, form, ownerId, "КЗ-2025-03117", seq, at, withNavigator: false, ct);
        if (app.Status == ApplicationStatus.ManualReview)
            app.ApplyOutcome(new DecisionOutcome(DecisionKind.Approve, "Заявка соответствует критериям банка, одобрено на запрошенных условиях."),
                Analyst, rules.Value, decidedAt.AddHours(3), quote);
        app.RespondToOffer(OfferAnswer.Accept, at.AddDays(1).AddHours(2));
        app.SignAndIssue(at.AddDays(2).AddHours(1));
        return app;
    }

    /// <summary>Заявка очереди банка: у заявки компании демо-клиента владелец — он, чтобы клиент видел её в своём кабинете; остальные без владельца. Проходит этапы с историческими датами; для «нужны документы» сотрудник запрашивает договор аренды.</summary>
    private async Task<LoanApplication> BuildQueueApplicationAsync(TestCompany c, Guid? ownerId, string number, int seq, DateTime submittedAt, bool analystRequestsLease, CancellationToken ct)
    {
        var (app, _, decidedAt, quote) = await RunStagesAsync(c, FormOf(c, CompanyOf(c, submittedAt)), ownerId, number, seq, submittedAt, withNavigator: true, ct);
        if (analystRequestsLease && app.Status == ApplicationStatus.ManualReview)
            app.ApplyOutcome(new DecisionOutcome(DecisionKind.RequestDocuments, "Нужен договор аренды помещения: проверим срок и размер платежа.", Documents: [DocumentKey.Lease]),
                Analyst, rules.Value, decidedAt.AddHours(1), quote);
        return app;
    }

    private const string Analyst = "Котова Мария, кредитный аналитик";

    private async Task SeedDemoApplicationsAsync(CancellationToken ct, bool emptyClient = false)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        const string actor = LoanApplication.SystemActor;
        // Демо-кредит принадлежит первому клиенту из конфигурации (порядок записей в БД не гарантирован).
        var clientEmail = auth.Value.Users
            .Where(u => Snake.TryParse<UserRole>(u.Role, out var r) && r == UserRole.Client)
            .Select(u => u.Email.Trim().ToLowerInvariant()).FirstOrDefault();
        var client = clientEmail is null ? null : await db.Users.FirstOrDefaultAsync(u => u.Email == clientEmail, ct);
        var seq = 0;
        var at = new DateTime(now.Year, now.Month, now.Day, 8, 0, 0, DateTimeKind.Utc);

        if (client is not null && !emptyClient)
        {
            db.Applications.Add(await BuildIssuedLoanAsync(client.Id, ++seq, ct));
        }

        // Остальная очередь банка: заявки в разных статусах проходят те же этапы, что и обычные (с датами за последние сутки).
        // Исход каждой задают правила решения, а не сид: Грин Логистик — одобрение, ТехСнаб — другие условия, Старт Плюс — стоп-фактор.
        (string Inn, string Number, int HoursAgo, bool RequestLease)[] queue =
        [
            ("7701234567", "КЗ-2026-10477", 1, false),
            ("7701234567", "КЗ-2026-10475", 3, true),
            ("6658123450", "КЗ-2026-10471", 20, false),
            ("7715432109", "КЗ-2026-10468", 22, false),
            ("7725987650", "КЗ-2026-10463", 25, false),
        ];
        foreach (var row in queue)
        {
            // Заявки компании демо-клиента принадлежат клиенту (он видит их в кабинете и отвечает на варианты); с «пустым клиентом» их нет.
            var owner = client is not null && !emptyClient && row.Inn == client.CompanyInn ? client.Id : (Guid?)null;
            db.Applications.Add(await BuildQueueApplicationAsync(TestCompanies.Find(row.Inn)!, owner, row.Number, ++seq, now.AddHours(-row.HoursAgo), row.RequestLease, ct));
        }
        await db.SaveChangesAsync(ct);
    }
}
