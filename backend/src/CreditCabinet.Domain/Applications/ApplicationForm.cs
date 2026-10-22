namespace CreditCabinet.Domain.Applications;

public sealed record ApplicationForm
{
    public long? Amount { get; init; }
    public int? Term { get; init; }
    public string Purpose { get; init; } = "";
    public string What { get; init; } = "";
    public string Inn { get; init; } = "";
    public CompanyInfo? Company { get; init; }
    public string ContactName { get; init; } = "";
    public string Position { get; init; } = "";
    public string Phone { get; init; } = "";
    public long? Revenue { get; init; }
    public long? Expenses { get; init; }
    public long? Debt { get; init; }
    public long? Payments { get; init; }
    /// <summary>Какие показатели подставлены из выписки: revenue, expenses, payments.</summary>
    public List<string> FromStatement { get; init; } = [];
    public bool Consent { get; init; }
    /// <summary>Полная стоимость покупки, на которую берётся кредит (необязательно). null — неизвестно, не ноль.</summary>
    public long? PurchaseCost { get; init; }
    /// <summary>Собственные средства, выделенные именно на эту покупку (необязательно). null — неизвестно, не ноль.</summary>
    public long? OwnFunds { get; init; }

    // Проверка кандидата только читает остальные сведения; исходную анкету не меняем.
    internal ApplicationForm WithTerms(long? amount, int? term)
    {
        return this with { Amount = amount, Term = term };
    }
}
