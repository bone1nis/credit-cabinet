namespace CreditCabinet.Domain;

public sealed record LoanProduct(
    string Id,
    string Name,
    long MinAmount,
    long MaxAmount,
    int MinTerm,
    int MaxTerm,
    double Rate,
    IReadOnlyList<DocumentKey> RequiredDocuments,
    IReadOnlyList<DocumentKey> OptionalDocuments,
    IReadOnlyList<string> Purposes)
{
    public IEnumerable<DocumentKey> AllDocuments => RequiredDocuments.Concat(OptionalDocuments);
}

/// <summary>Каталог продуктов. Задаётся конфигурацией, а не кодом: ставки и лимиты утверждает аналитик.</summary>
public sealed class LoanCatalog(IEnumerable<LoanProduct> products)
{
    private readonly Dictionary<string, LoanProduct> _products = products.ToDictionary(p => p.Id);

    public IReadOnlyCollection<LoanProduct> All => _products.Values;

    public LoanProduct? Find(string? id) => id is not null && _products.TryGetValue(id, out var p) ? p : null;

    public LoanProduct Require(string? id) =>
        Find(id) ?? throw DomainException.Validation("product", "Неизвестный продукт");
}

public static class DocumentCatalog
{
    public static string Title(DocumentKey key) => key switch
    {
        DocumentKey.Invoice => "Счёт или КП на оборудование",
        DocumentKey.Statement => "Выписка по расчётному счёту за 12 месяцев",
        DocumentKey.Reports => "Бухгалтерская отчётность за 2025 год",
        DocumentKey.Lease => "Договор аренды помещения",
        DocumentKey.Osv => "Оборотно-сальдовая ведомость по счёту 62",
        _ => key.ToString(),
    };

    public static string Short(DocumentKey key) => key switch
    {
        DocumentKey.Invoice => "Счёт или КП",
        DocumentKey.Statement => "Выписка по счёту",
        DocumentKey.Reports => "Отчётность за 2025 год",
        DocumentKey.Lease => "Договор аренды",
        DocumentKey.Osv => "ОСВ по счёту 62",
        _ => key.ToString(),
    };

    /// <summary>Документы, которые аналитик может запросить дополнительно.</summary>
    public static readonly IReadOnlyList<DocumentKey> RequestableByAnalyst = [DocumentKey.Lease, DocumentKey.Osv];

    public static string ShortList(IEnumerable<DocumentKey> keys) =>
        string.Join(", ", keys.Select(k => Short(k).ToLowerInvariant()));
}
