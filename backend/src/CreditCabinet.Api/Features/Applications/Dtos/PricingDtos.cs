namespace CreditCabinet.Api.Features.Applications.Dtos;

public sealed record RateAdjustmentDto(string Code, double Delta, string Text);

/// <summary>Ставка с основанием. Rate — годовая доля (0.2 = 20%). Complete=false — часть фактов неизвестна, ставка предварительная.</summary>
public sealed record RateQuoteDto(double BaseRate, double Rate, IReadOnlyList<RateAdjustmentDto> Adjustments, string PolicyVersion, bool Complete);
