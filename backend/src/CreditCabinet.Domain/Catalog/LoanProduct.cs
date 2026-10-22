using CreditCabinet.Domain.Applications;

namespace CreditCabinet.Domain.Catalog;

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
