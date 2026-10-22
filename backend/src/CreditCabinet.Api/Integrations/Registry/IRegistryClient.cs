using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Integrations.Registry;

/// <summary>Мок ЕГРЮЛ/ФНС (ml-services, GET /company/{inn}). null — компании нет.</summary>
public interface IRegistryClient
{
    Task<RegistryRecord?> GetCompanyAsync(string inn, CancellationToken ct);
}
