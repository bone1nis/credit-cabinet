using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Integrations.Bureau;
using CreditCabinet.Api.Integrations.Registry;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Risk;
using Microsoft.Extensions.Options;

namespace CreditCabinet.Api.Features.Applications.Processing;

/// <summary>
/// Сведения ЕГРЮЛ и БКИ по ИНН заявки. Один источник для пайплайна (снимок сохраняется в заявке)
/// и предварительной проверки черновика (снимок живёт только в памяти запроса).
/// Недоступность сервиса — MlUnavailableException, без подстановки данных.
/// </summary>
public sealed class EnrichmentSource(
    IRegistryClient registry,
    ICreditBureauClient bureau,
    IOptions<IntegrationsOptions> integrations)
{
    public async Task<EnrichmentSnapshot> FetchAsync(LoanApplication app, DateTime now, CancellationToken ct)
    {
        var inn = ApplicationValidator.Digits(app.Form.Inn);
        var company = await registry.GetCompanyAsync(inn, ct);
        var history = await bureau.GetHistoryAsync(inn, ct);
        var stub = integrations.Value.Mode.Equals("Stub", StringComparison.OrdinalIgnoreCase);
        return new EnrichmentSnapshot
        {
            Registry = company, CreditHistory = history, At = now, Source = stub ? "stub" : "ml-services",
        };
    }
}
