using System.Text.Json;
using CreditCabinet.Api.Features.Cashflow.Commands;
using CreditCabinet.Api.Features.Cashflow.Dtos;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Api.Features.Cashflow;

public static class CashflowMapper
{
    public static CashflowCommand ToCommand(CashflowRequestDto request)
    {
        var data = request.FinancialData;
        if (data.ValueKind != JsonValueKind.Object || data.GetRawText().Length > 8 * 1024 * 1024)
            throw DomainException.Validation("financialData", "Нужен объект финансовых данных не более 8 MiB.");
        if (!data.TryGetProperty("opening_balance", out var opening) || !opening.TryGetDecimalSafe(out var balance)
            || balance is < -1_000_000_000_000m or > 1_000_000_000_000m)
            throw DomainException.Validation("openingBalance", "Укажите остаток на дату расчёта в допустимом диапазоне.");
        return new CashflowCommand(data.Clone());
    }

    public static CashflowResponseDto ToDto(CashflowResult result) => new(result.Analysis);

    internal static bool TryGetDecimalSafe(this JsonElement value, out decimal result)
    {
        result = 0;
        return value.ValueKind == JsonValueKind.Number && value.TryGetDecimal(out result);
    }
}
