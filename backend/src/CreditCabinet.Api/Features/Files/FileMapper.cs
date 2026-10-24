using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Files.Dtos;
using CreditCabinet.Api.Integrations.Statements;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Files;

namespace CreditCabinet.Api.Features.Files;

public static class FileMapper
{
    public static AttachmentDto ToDto(StoredFile f) =>
        new(f.Id, f.FileName, f.Size, f.MimeType, f.UploadedAt, AttachmentOrigin.Application, false);

    public static FileAttachment ToAttachment(AttachmentDto dto) =>
        new(dto.Id, dto.Name, dto.Size, dto.Origin, dto.Demo);

    public static StatementExtractionDto ToDto(StatementExtraction e) => new(
        e.Source, e.Model, e.PeriodFrom, e.PeriodTo,
        e.Fields.ToDictionary(kv => kv.Key, kv => new StatementFieldDto(kv.Value.Value, kv.Value.Evidence, kv.Value.Page, kv.Value.Confidence)),
        e.Warnings,
        e.Accounts?.Select(a => new StatementAccountDto(a.Number.Length > 4 ? "…" + a.Number[^4..] : a.Number,
            a.From, a.To, a.OpeningBalance, a.TotalIn, a.TotalOut, a.ClosingBalance)).ToList(),
        e.OperationsCount);
}
