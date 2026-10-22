namespace CreditCabinet.Domain.Navigator;

/// <summary>Ответ клиента на проверенные варианты: выбор кандидата (запрос рассмотрения) либо «ни один не подходит». Не оффер и не согласие.</summary>
public sealed record NavigatorResponse
{
    public Guid Id { get; init; }
    public DateTime At { get; init; }
    public Guid Revision { get; init; }
    /// <summary>select | not_suitable.</summary>
    public string Kind { get; init; } = "";
    public string? CandidateId { get; init; }
    /// <summary>Параметры выбранного кандидата берёт сервер, а не браузер.</summary>
    public long? Amount { get; init; }
    public int? Term { get; init; }
    public string? Reason { get; init; }
    public string? Comment { get; init; }
}
