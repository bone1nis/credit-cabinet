using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Catalog;

/// <summary>Каталог продуктов. Задаётся конфигурацией, а не кодом: ставки и лимиты утверждает аналитик.</summary>
public sealed class LoanCatalog(IEnumerable<LoanProduct> products)
{
    private readonly Dictionary<string, LoanProduct> _products = products.ToDictionary(p => p.Id);

    public IReadOnlyCollection<LoanProduct> All => _products.Values;

    public LoanProduct? Find(string? id) => id is not null && _products.TryGetValue(id, out var p) ? p : null;

    public LoanProduct Require(string? id) =>
        Find(id) ?? throw DomainException.Validation("product", "Неизвестный продукт");
}
