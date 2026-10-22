using CreditCabinet.Api.Data;
using CreditCabinet.Api.Data.Seeding;
using CreditCabinet.Api.Features.Applications;
using CreditCabinet.Api.Features.Applications.Processing;
using CreditCabinet.Api.Integrations.Registry;
using CreditCabinet.Api.Integrations.Stubs;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;

namespace CreditCabinet.Api.Features.Demo;

/// <summary>
/// Симулятор потока заявок: «клиенты» из тестовых компаний подают заявки, которые проходят настоящий пайплайн
/// (реестр, БКИ, скоринг, правила). Так очередь банка наполняется разными исходами, а ML проверяется на тех же профилях.
/// </summary>
public sealed class SyntheticApplicants(
    AppDbContext db,
    LoanCatalog catalog,
    IRegistryClient registry,
    ApplicationPipeline pipeline,
    TimeProvider clock)
{
    public async Task<List<LoanApplication>> GenerateAsync(int count, CancellationToken ct)
    {
        var result = new List<LoanApplication>();
        var companies = TestCompanies.All;
        for (var i = 0; i < count; i++)
        {
            var c = companies[i % companies.Count];
            var now = clock.GetUtcNow().UtcDateTime;
            var product = catalog.Require(c.Product);
            var record = await registry.GetCompanyAsync(c.Inn, ct);
            var company = record is null
                ? new CompanyInfo { Source = CompanySource.Manual, Name = c.Name, Inn = c.Inn, Okved = c.Okved, Address = c.Address }
                : new CompanyInfo
                {
                    Source = CompanySource.Registry, Name = record.Name, Inn = record.Inn, Ogrn = record.Ogrn, Director = record.Director,
                    RegisteredAt = ApplicationValidator.ParseDate(record.RegisteredAt)?.ToString("dd.MM.yyyy") ?? "",
                    Okved = $"{record.Okved} — {record.OkvedName}", Address = record.Address,
                };

            var (seq, number) = await ApplicationNumbers.NextAsync(db, now, ct);
            var app = LoanApplication.CreateDraft(Guid.NewGuid(), seq, number, null, product, null, now);
            var documents = product.RequiredDocuments.Select(key => new ApplicationDocument
            {
                Key = key, Id = Guid.NewGuid(), Name = $"{key}-{c.Inn}.pdf", Size = 250_000, MimeType = "application/pdf",
                UploadedAt = now, Origin = AttachmentOrigin.Application, Demo = true,
            }).ToList();
            app.SaveDraft(new DraftPayload(product.Id, DatabaseInitializer.FormOf(c, company), documents, 5, 5), catalog, now);
            app.Submit(catalog, now);
            db.Applications.Add(app);
            await db.SaveChangesAsync(ct);
            await pipeline.RunAsync(app, ct);
            result.Add(app);
        }
        return result;
    }
}
