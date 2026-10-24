using System.Text;
using CreditCabinet.Api.Common;
using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Data;
using CreditCabinet.Api.Integrations.Statements;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Files;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Files;

public sealed class FileService(
    AppDbContext db, IOptions<StorageOptions> storage, IOptions<DemoOptions> demo, TimeProvider clock)
{
    private static readonly string[] Extensions = ["pdf", "jpg", "jpeg", "png", "txt"];

    private string Root
    {
        get
        {
            var path = Path.GetFullPath(storage.Value.Path);
            Directory.CreateDirectory(path);
            return path;
        }
    }

    public async Task<StoredFile> SaveAsync(Guid userId, IFormFile file, CancellationToken ct)
    {
        var name = Path.GetFileName(file.FileName);
        if (name.Length > 200) name = name[^200..];
        var ext = Path.GetExtension(name).TrimStart('.').ToLowerInvariant();
        if (!Extensions.Contains(ext))
            throw new ApiException(StatusCodes.Status415UnsupportedMediaType, "file_rejected",
                $"Ошибка загрузки: формат {(ext.Length > 0 ? ext.ToUpperInvariant() : "файла")} не поддерживается. Сохраните файл в PDF, JPG или PNG (выписка — также файл обмена 1С .txt)");
        if (file.Length == 0)
            throw new ApiException(StatusCodes.Status415UnsupportedMediaType, "file_rejected", "Файл пустой. Выберите другой файл");
        if (file.Length > storage.Value.MaxFileBytes)
            throw new ApiException(StatusCodes.Status413PayloadTooLarge, "file_rejected", "Файл больше 20 МБ. Сожмите его или выберите другой");

        var id = Guid.NewGuid();
        var path = Path.Combine(Root, id.ToString("N"));
        await using (var stream = File.Create(path))
            await file.CopyToAsync(stream, ct);

        if (!await LooksLikeExpectedType(path, ext, ct))
        {
            File.Delete(path);
            throw new ApiException(StatusCodes.Status415UnsupportedMediaType, "file_rejected",
                "Содержимое файла не соответствует его формату. Сохраните файл в PDF, JPG или PNG");
        }

        var stored = new StoredFile
        {
            Id = id, OwnerUserId = userId, FileName = name, Size = file.Length, StoragePath = path,
            MimeType = ext switch { "pdf" => "application/pdf", "png" => "image/png", "txt" => "text/plain", _ => "image/jpeg" },
            UploadedAt = clock.GetUtcNow().UtcDateTime,
        };
        db.Files.Add(stored);
        await db.SaveChangesAsync(ct);
        return stored;
    }

    /// <summary>
    /// Текст выписки, вставленный клиентом: сохраняется как файл «Выписка_1С.txt» в UTF-8 с BOM (чтобы разбор не зависел
    /// от строки «Кодировка=» в тексте) с тем же ограничением размера, что у файлов. Принимается только формат 1CClientBankExchange.
    /// </summary>
    public async Task<StoredFile> SaveStatementTextAsync(Guid userId, string? text, CancellationToken ct)
    {
        var body = (text ?? "").TrimStart(' ', '\t', '\r', '\n', '\uFEFF');
        if (body.Length == 0) throw DomainException.Validation("text", "Вставьте текст выписки.");
        var bytes = new UTF8Encoding(true).GetPreamble().Concat(Encoding.UTF8.GetBytes(body)).ToArray();
        if (bytes.Length > storage.Value.MaxFileBytes)
            throw new ApiException(StatusCodes.Status413PayloadTooLarge, "file_rejected", "Текст выписки больше 20 МБ. Загрузите файл или сократите период");
        if (!ClientBankStatementParser.LooksLike(bytes))
            throw DomainException.Validation("text", "Текст не похож на выписку в формате 1CClientBankExchange: он должен начинаться со строки «1CClientBankExchange».");

        return await SaveStatementBytesAsync(userId, "Выписка_1С.txt", bytes, ct);
    }

    /// <summary>Готовая выписка 1С (вставленный текст или обороты счёта) как обычный файл клиента.</summary>
    public async Task<StoredFile> SaveStatementBytesAsync(Guid userId, string name, byte[] bytes, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        var path = Path.Combine(Root, id.ToString("N"));
        await File.WriteAllBytesAsync(path, bytes, ct);
        var stored = new StoredFile
        {
            Id = id, OwnerUserId = userId, FileName = name, Size = bytes.Length, StoragePath = path,
            MimeType = "text/plain", UploadedAt = clock.GetUtcNow().UtcDateTime,
        };
        db.Files.Add(stored);
        await db.SaveChangesAsync(ct);
        return stored;
    }

    private static async Task<bool> LooksLikeExpectedType(string path, string ext, CancellationToken ct)
    {
        var head = new byte[24];
        await using var stream = File.OpenRead(path);
        var read = await stream.ReadAsync(head, ct);
        return ext switch
        {
            "pdf" => read >= 4 && head[0] == '%' && head[1] == 'P' && head[2] == 'D' && head[3] == 'F',
            "png" => read >= 4 && head[0] == 0x89 && head[1] == 'P' && head[2] == 'N' && head[3] == 'G',
            // Текстовый файл принимается только как выписка формата обмена 1С; произвольный .txt не сохраняется.
            "txt" => ClientBankStatementParser.LooksLike(head.AsSpan(0, read)),
            _ => read >= 3 && head[0] == 0xFF && head[1] == 0xD8 && head[2] == 0xFF,
        };
    }

    public async Task<StoredFile> GetAsync(Guid id, CancellationToken ct) =>
        await db.Files.FirstOrDefaultAsync(f => f.Id == id, ct) ?? throw DomainException.NotFound("Файл не найден.");

    /// <summary>Сотрудник банка читает только файлы, приложенные к отправленным заявкам; чужие черновики и неприкреплённые файлы недоступны.</summary>
    public async Task<bool> IsAttachedToSubmittedApplicationAsync(Guid fileId, CancellationToken ct)
    {
        var documents = await db.Applications.AsNoTracking()
            .Where(a => a.Status != ApplicationStatus.Draft).Select(a => a.Documents).ToListAsync(ct);
        return documents.Any(list => list.Any(d => d.Id == fileId && !d.Demo));
    }

    public Stream Open(StoredFile file) =>
        File.Exists(file.StoragePath)
            ? File.OpenRead(file.StoragePath)
            : throw DomainException.NotFound("Файл удалён из хранилища. Загрузите его повторно.");

    /// <summary>
    /// Превращает вложения из запроса в документы заявки. Метаданные настоящих файлов берутся из хранилища,
    /// а не из запроса; чужие файлы приложить нельзя. Демонстрационные вложения допускает только конфигурация.
    /// </summary>
    public async Task<List<ApplicationDocument>> ResolveAsync(
        Guid userId, IReadOnlyDictionary<DocumentKey, FileAttachment> attachments, CancellationToken ct)
    {
        var result = new List<ApplicationDocument>();
        foreach (var (key, dto) in attachments)
        {
            if (dto.Demo)
            {
                if (!demo.Value.AllowDemoAttachments)
                    throw DomainException.Validation("documents", "Демонстрационные документы отключены. Загрузите настоящий файл.");
                result.Add(new ApplicationDocument
                {
                    Key = key, Id = dto.Id == Guid.Empty ? Guid.NewGuid() : dto.Id, Name = Trim(dto.Name), Size = Math.Max(0, dto.Size),
                    MimeType = "application/pdf", UploadedAt = clock.GetUtcNow().UtcDateTime, Origin = Origin(dto), Demo = true,
                });
                continue;
            }

            var stored = await db.Files.FirstOrDefaultAsync(f => f.Id == dto.Id, ct);
            if (stored is null || stored.OwnerUserId != userId)
                throw DomainException.Validation("documents", "Файл не найден. Загрузите документ повторно.");
            result.Add(new ApplicationDocument
            {
                Key = key, Id = stored.Id, Name = stored.FileName, Size = stored.Size, MimeType = stored.MimeType,
                UploadedAt = stored.UploadedAt, Origin = Origin(dto), Demo = false,
            });
        }
        return result;
    }

    private static AttachmentOrigin Origin(FileAttachment dto) =>
        dto.Origin is AttachmentOrigin.StatementAutofill or AttachmentOrigin.BankTurnover ? dto.Origin : AttachmentOrigin.Application;

    private static string Trim(string? name) => (name ?? "document.pdf") is { Length: > 200 } n ? n[..200] : name ?? "document.pdf";
}
