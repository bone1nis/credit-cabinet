namespace CreditCabinet.Api.Features.Applications.Dtos;

public sealed record AdviceResponse(
    string Source, string Summary, List<AdviceLimitDto> Limits, List<AdviceItemDto> Recommendations);

public sealed record AdviceLimitDto(string Product, string ProductName, long MaxAmount, int Term, double MonthlyPayment);

public sealed record AdviceItemDto(string Title, string Text);
