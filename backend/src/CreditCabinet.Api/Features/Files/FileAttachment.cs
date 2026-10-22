using CreditCabinet.Domain.Applications;

namespace CreditCabinet.Api.Features.Files;

/// <summary>Ссылка на вложение в команде: метаданные настоящих файлов сервис берёт из хранилища, а не отсюда.</summary>
public sealed record FileAttachment(Guid Id, string? Name, long Size, AttachmentOrigin Origin, bool Demo);
