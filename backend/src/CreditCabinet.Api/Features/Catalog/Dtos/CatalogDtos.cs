using CreditCabinet.Domain.Applications;

namespace CreditCabinet.Api.Features.Catalog.Dtos;

public sealed record CreditPolicyDto(double MaxDebtLoad);

public sealed record ProductDto(
    string Id, string Name, string ForText, long MinAmount, long MaxAmount, int MinTerm, int MaxTerm, double Rate,
    List<DocumentKey> RequiredDocuments, List<DocumentKey> OptionalDocuments, List<string> Purposes, string Note);

public sealed record RecommendRequest(string PurposeText);

public sealed record RecommendResponse(string ProductCode, double Confidence, string Reason, string Source);
