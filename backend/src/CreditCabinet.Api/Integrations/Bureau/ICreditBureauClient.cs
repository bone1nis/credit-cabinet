using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Integrations.Bureau;

/// <summary>Мок БКИ (ml-services, GET /credit-history/{inn}). null — истории нет.</summary>
public interface ICreditBureauClient
{
    Task<CreditHistoryRecord?> GetHistoryAsync(string inn, CancellationToken ct);
}
