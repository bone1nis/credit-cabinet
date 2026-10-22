namespace CreditCabinet.Domain.Risk;

/// <summary>Ответ реестра (ЕГРЮЛ/ФНС). Контракт — docs/ml-contract.md.</summary>
public sealed record RegistryRecord
{
    public string Inn { get; init; } = "";
    public string Name { get; init; } = "";
    public CompanyStatus Status { get; init; }
    /// <summary>yyyy-MM-dd.</summary>
    public string RegisteredAt { get; init; } = "";
    public string Director { get; init; } = "";
    public string Okved { get; init; } = "";
    public string OkvedName { get; init; } = "";
    public string Address { get; init; } = "";
    public string? Ogrn { get; init; }
    /// <summary>Выручка за 12 месяцев по данным ФНС — для сверки с анкетой.</summary>
    public long? FnsRevenue12m { get; init; }
    /// <summary>Динамика выручки за год по данным ФНС: 0.12 = +12%.</summary>
    public double? RevenueGrowth { get; init; }
}
