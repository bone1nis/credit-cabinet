using CreditCabinet.Domain.Applications;

namespace CreditCabinet.Domain.Catalog;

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
