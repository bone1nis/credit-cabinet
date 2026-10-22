using System.Text.Json;

namespace CreditCabinet.Api.Features.Cashflow;

public sealed record CashflowResult(JsonElement Analysis);
