using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Domain.Decisioning;

public sealed record DecisionInput(
    LoanProduct Product,
    ApplicationForm Form,
    CompanyStatus? CompanyStatus,
    int? BusinessAgeMonths,
    int? CurrentOverdueDays,
    int? MaxOverdueDays12m,
    ScoringSnapshot? Scoring,
    /// <summary>Выручка за 12 месяцев по данным ФНС (реестр), если известна: для сверки с заявленной.</summary>
    long? FnsRevenue12m = null);
