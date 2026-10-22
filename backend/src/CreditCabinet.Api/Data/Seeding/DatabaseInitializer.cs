using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Features.Applications;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Features.Auth;
using CreditCabinet.Api.Integrations.Stubs;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Common;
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
    ApplicationPipeline pipeline,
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
            var c = TestCompanies.Find("7701234567")!;
            var express = catalog.Require("express");
            var form = FormOf(c, CompanyOf(c, now)) with { Amount = 1_200_000, Term = 24, Purpose = "Текущие расходы бизнеса" };
            var loan = LoanApplication.CreateSeeded(
                Guid.NewGuid(), ++seq, "КЗ-2025-03117", client.Id, express, form, ApplicationStatus.Issued,
                new DateTime(2025, 3, 14, 9, 0, 0, DateTimeKind.Utc), actor, "Исторический кредит клиента. Остаток долга 800 000 ₽");
            db.Applications.Add(loan);
        }

        // Заявка в ручной проверке проходит настоящий пайплайн (реестр, БКИ, оценка, правила, навигатор): иначе у неё нет
        // оценки риска и аналитик не мог бы проверить и предложить другие условия. Пекарня — сценарий «ручная проверка».
        await SeedPipelineApplicationAsync(TestCompanies.Find("7701234567")!, "КЗ-2026-10477", ++seq, now, ct);

        // Остальная очередь банка: чужие заявки в разных статусах (как в handoff). Они не прогонялись через пайплайн.
        (string Inn, string Number, ApplicationStatus Status, int HoursAgo, string Text)[] queue =
        [
            ("500312345678", "КЗ-2026-10475", ApplicationStatus.NeedDocs, 3, "Запрошен договор аренды помещения"),
            ("6658123450", "КЗ-2026-10471", ApplicationStatus.CounterOffer, 20, "Предложены другие условия"),
            ("7715432109", "КЗ-2026-10468", ApplicationStatus.Approved, 22, "Одобрено автоматически по правилам"),
            ("7725987650", "КЗ-2026-10463", ApplicationStatus.Declined, 25, "Стоп-фактор: бизнесу меньше 3 месяцев"),
        ];
        foreach (var row in queue)
        {
            var c = TestCompanies.Find(row.Inn)!;
            var product = catalog.Require(c.Product);
            var app = LoanApplication.CreateSeeded(
                Guid.NewGuid(), ++seq, row.Number, null, product, FormOf(c, CompanyOf(c, now)), row.Status,
                at.AddHours(-row.HoursAgo), row.Status is ApplicationStatus.NeedDocs or ApplicationStatus.CounterOffer ? "Котова Мария" : actor, row.Text);
            var validUntil = now.AddDays(7);
            app.AttachSeedDetails(
                row.Status switch
                {
                    ApplicationStatus.CounterOffer => new Offer { Amount = 21_000_000, Term = 60, Reason = OfferReason.Dti, Comment = "Предложена меньшая сумма на более длинный срок.", ValidUntil = validUntil },
                    ApplicationStatus.Approved => new Offer { Amount = c.Amount, Term = c.Term, Reason = null, Comment = "Одобрено на запрошенных условиях.", ValidUntil = validUntil },
                    _ => null,
                },
                row.Status == ApplicationStatus.Declined
                    ? new Decline { Reasons = [DeclineReason.BusinessAge], Comment = "Бизнесу меньше 3 месяцев. Подайте заявку позже." }
                    : null,
                row.Status == ApplicationStatus.NeedDocs
                    ? new DocumentRequest { Documents = [DocumentKey.Lease], Comment = "Нужен договор аренды помещения.", RequestedAt = at.AddHours(-row.HoursAgo), ReturnTo = ApplicationStatus.ManualReview }
                    : null);
            db.Applications.Add(app);
        }
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Заявка тестовой компании без владельца: черновик → отправка → автоматические этапы, как у обычной заявки.</summary>
    private async Task SeedPipelineApplicationAsync(TestCompany c, string number, int seq, DateTime now, CancellationToken ct)
    {
        var product = catalog.Require(c.Product);
        var app = LoanApplication.CreateDraft(Guid.NewGuid(), seq, number, null, product, null, now);
        var documents = product.RequiredDocuments.Select(key => new ApplicationDocument
        {
            Key = key, Id = Guid.NewGuid(), Name = $"{key}-{c.Inn}.pdf", Size = 250_000, MimeType = "application/pdf",
            UploadedAt = now, Origin = AttachmentOrigin.Application, Demo = true,
        }).ToList();
        app.SaveDraft(new DraftPayload(product.Id, FormOf(c, CompanyOf(c, now)), documents, 5, 5), catalog, now);
        app.Submit(catalog, now);
        db.Applications.Add(app);
        await db.SaveChangesAsync(ct);
        await pipeline.RunAsync(app, ct);
    }
}
