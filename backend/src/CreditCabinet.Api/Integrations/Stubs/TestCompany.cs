using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Api.Integrations.Stubs;

/// <summary>
/// Тестовые компании — синтетика. Те же ИНН обязан отдавать ml-services (docs/ml-tasks.md):
/// на них построены тестовые сценарии и демо. Заявка — то, что подаёт «клиент» в симуляторе очереди.
/// </summary>
public sealed record TestCompany(
    string Inn, string Name, string Ogrn, string Director, string Position, string Phone,
    int AgeMonths, CompanyStatus Status, double Growth, long FnsRevenue,
    string Okved, string OkvedName, string Address,
    int ActiveLoans, long Debt, long MonthlyPayments, int MaxOverdue12m, int CurrentOverdue,
    string Product, long Amount, int Term, long Revenue, long Expenses, string Purpose, string What,
    string ExpectedOutcome,
    /// <summary>Фиксированная дата регистрации (yyyy-MM-dd). Если не задана, считается от возраста.</summary>
    string? FixedRegisteredAt = null);
