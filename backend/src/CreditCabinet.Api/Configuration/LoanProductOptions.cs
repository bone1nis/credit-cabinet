using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;

namespace CreditCabinet.Api.Configuration;

/// <summary>Продукт из конфигурации: условия задаёт аналитик, в коде их нет.</summary>
public sealed class LoanProductOptions
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public long MinAmount { get; set; }
    public long MaxAmount { get; set; }
    public int MinTerm { get; set; }
    public int MaxTerm { get; set; }
    /// <summary>Годовая ставка для расчёта платежа (0.19 = 19%).</summary>
    public double Rate { get; set; }
    public List<DocumentKey> RequiredDocuments { get; set; } = [];
    public List<DocumentKey> OptionalDocuments { get; set; } = [];
    public List<string> Purposes { get; set; } = [];
    public string ForText { get; set; } = "";
    public string Note { get; set; } = "";

    public LoanProduct ToProduct() =>
        new(Id, Name, MinAmount, MaxAmount, MinTerm, MaxTerm, Rate, RequiredDocuments, OptionalDocuments, Purposes);
}
