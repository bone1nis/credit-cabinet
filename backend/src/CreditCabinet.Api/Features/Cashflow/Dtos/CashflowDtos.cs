using System.Text.Json;

namespace CreditCabinet.Api.Features.Cashflow.Dtos;

/// <summary>Вложенный financialData следует версионированной схеме cashflow, без смешения с банковским DTO.</summary>
public sealed record CashflowRequestDto(JsonElement FinancialData);
public sealed record CashflowResponseDto(JsonElement Analysis);
