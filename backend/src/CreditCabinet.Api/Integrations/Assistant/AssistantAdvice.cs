using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Integrations.Assistant;

public sealed record AssistantAdviceRequest(
    string ApplicationNumber,
    string CompanyName,
    long? Revenue,
    long? Expenses,
    long? MonthlyPayments,
    ScoringSnapshot? Scoring,
    IReadOnlyList<AdviceLimitInput> Limits);

public sealed record AdviceLimitInput(string Product, string ProductName, long MaxAmount, int TermMonths, double MonthlyPayment);

public sealed record AssistantAdvice(string Summary, IReadOnlyList<(string Title, string Text)> Recommendations, string Model);
