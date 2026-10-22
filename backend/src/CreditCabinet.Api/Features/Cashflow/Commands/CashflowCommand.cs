using System.Text.Json;

namespace CreditCabinet.Api.Features.Cashflow.Commands;

/// <summary>Снимок данных для отдельного расчёта. Не является командой изменения заявки.</summary>
public sealed record CashflowCommand(JsonElement FinancialData);
