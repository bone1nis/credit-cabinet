namespace CreditCabinet.Domain;

// Значения ниже сохраняются в БД как JSON и отдаются через API (см. Contracts в проекте Api).

public sealed class CompanyInfo
{
    public CompanySource Source { get; set; }
    public string Name { get; set; } = "";
    public string Inn { get; set; } = "";
    public string? Ogrn { get; set; }
    public string? Director { get; set; }
    /// <summary>ДД.ММ.ГГГГ, как в анкете.</summary>
    public string RegisteredAt { get; set; } = "";
    public string Okved { get; set; } = "";
    public string Address { get; set; } = "";
}

public sealed class ApplicationForm
{
    public long? Amount { get; set; }
    public int? Term { get; set; }
    public string Purpose { get; set; } = "";
    public string What { get; set; } = "";
    public string Inn { get; set; } = "";
    public CompanyInfo? Company { get; set; }
    public string ContactName { get; set; } = "";
    public string Position { get; set; } = "";
    public string Phone { get; set; } = "";
    public long? Revenue { get; set; }
    public long? Expenses { get; set; }
    public long? Debt { get; set; }
    public long? Payments { get; set; }
    /// <summary>Какие показатели подставлены из выписки: revenue, expenses, payments.</summary>
    public List<string> FromStatement { get; set; } = [];
    public bool Consent { get; set; }

    // Проверка кандидата только читает остальные сведения; исходную анкету не меняем.
    internal ApplicationForm WithTerms(long? amount, int? term)
    {
        var candidate = (ApplicationForm)MemberwiseClone();
        candidate.Amount = amount;
        candidate.Term = term;
        return candidate;
    }
}

public sealed class ApplicationDocument
{
    public DocumentKey Key { get; set; }
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public long Size { get; set; }
    public string MimeType { get; set; } = "";
    public DateTime UploadedAt { get; set; }
    public AttachmentOrigin Origin { get; set; }
    /// <summary>Демонстрационное имя без содержимого файла.</summary>
    public bool Demo { get; set; }
}

public sealed class Offer
{
    public long Amount { get; set; }
    public int Term { get; set; }
    /// <summary>null — одобрение на запрошенных условиях.</summary>
    public OfferReason? Reason { get; set; }
    public string Comment { get; set; } = "";
    public DateTime ValidUntil { get; set; }
    /// <summary>Итоговая годовая ставка оффера; null у предложений, созданных до ценовой политики (тогда действует ставка каталога).</summary>
    public double? Rate { get; set; }
    public List<RateAdjustment>? RateBasis { get; set; }
    public string? PricingVersion { get; set; }

    /// <summary>Фиксирует ставку и основание в оффере.</summary>
    public Offer WithRate(RateQuote? quote)
    {
        if (quote is null) return this;
        Rate = quote.Rate;
        RateBasis = quote.Adjustments.Select(a => new RateAdjustment { Code = a.Code, Delta = a.Delta, Text = a.Text }).ToList();
        PricingVersion = quote.PolicyVersion;
        return this;
    }
}

public sealed class Decline
{
    public List<DeclineReason> Reasons { get; set; } = [];
    public string Comment { get; set; } = "";
}

public sealed class DocumentRequest
{
    public List<DocumentKey> Documents { get; set; } = [];
    public string Comment { get; set; } = "";
    public DateTime RequestedAt { get; set; }
    /// <summary>Куда вернуть заявку, когда клиент загрузит документы.</summary>
    public ApplicationStatus ReturnTo { get; set; } = ApplicationStatus.ManualReview;
}

/// <summary>Ответ реестра (ЕГРЮЛ/ФНС). Контракт — docs/ml-contract.md.</summary>
public sealed class RegistryRecord
{
    public string Inn { get; set; } = "";
    public string Name { get; set; } = "";
    public CompanyStatus Status { get; set; }
    /// <summary>yyyy-MM-dd.</summary>
    public string RegisteredAt { get; set; } = "";
    public string Director { get; set; } = "";
    public string Okved { get; set; } = "";
    public string OkvedName { get; set; } = "";
    public string Address { get; set; } = "";
    public string? Ogrn { get; set; }
    /// <summary>Выручка за 12 месяцев по данным ФНС — для сверки с анкетой.</summary>
    public long? FnsRevenue12m { get; set; }
    /// <summary>Динамика выручки за год по данным ФНС: 0.12 = +12%.</summary>
    public double? RevenueGrowth { get; set; }
}

public sealed class CreditHistoryRecord
{
    public string Inn { get; set; } = "";
    public int ActiveLoans { get; set; }
    public long TotalDebt { get; set; }
    public long MonthlyPayments { get; set; }
    public int MaxOverdueDays12m { get; set; }
    public int CurrentOverdueDays { get; set; }
}

public sealed class EnrichmentSnapshot
{
    public RegistryRecord? Registry { get; set; }
    public CreditHistoryRecord? CreditHistory { get; set; }
    public DateTime At { get; set; }
    /// <summary>"ml-services" или "stub" — откуда взяты данные.</summary>
    public string Source { get; set; } = "";
}

public sealed class ScoreFactor
{
    public string Feature { get; set; } = "";
    /// <summary>positive или negative.</summary>
    public string Impact { get; set; } = "";
    public string Text { get; set; } = "";
}

public sealed class ScoringSnapshot
{
    public int Score { get; set; }
    public RiskLevel RiskLevel { get; set; }
    public double ProbabilityOfDefault { get; set; }
    public List<ScoreFactor> Factors { get; set; } = [];
    public string ModelVersion { get; set; } = "";
    /// <summary>true — значение дала заглушка backend, а не ML-сервис.</summary>
    public bool IsStub { get; set; }
    public DateTime At { get; set; }
}

/// <summary>Черновик решения для аналитика: от LLM-ассистента или (явно помеченный) от правил.</summary>
public sealed class AiDraft
{
    /// <summary>"llm" или "rules".</summary>
    public string Source { get; set; } = "";
    public string Model { get; set; } = "";
    public DecisionKind Recommendation { get; set; }
    public long? Amount { get; set; }
    public int? Term { get; set; }
    public OfferReason? OfferReason { get; set; }
    public List<DocumentKey> Documents { get; set; } = [];
    public List<DeclineReason> DeclineReasons { get; set; } = [];
    public string CommentForClient { get; set; } = "";
    public List<string> Rationale { get; set; } = [];
    public List<string> Risks { get; set; } = [];
    public List<string> Verify { get; set; } = [];
    public DateTime CreatedAt { get; set; }
}

/// <summary>Состояние автоматической обработки, когда внешний сервис временно недоступен.</summary>
public sealed class ProcessingState
{
    public string Message { get; set; } = "";
    public int Attempts { get; set; }
    public DateTime NextAttemptAt { get; set; }
}

public sealed class StatusHistoryEntry
{
    public long Id { get; set; }
    public Guid ApplicationId { get; set; }
    public DateTime At { get; set; }
    public string Actor { get; set; } = "";
    public ApplicationStatus? From { get; set; }
    public ApplicationStatus To { get; set; }
    public string Text { get; set; } = "";
}

public sealed class User
{
    public Guid Id { get; set; }
    public string Email { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public UserRole Role { get; set; }
    public string DisplayName { get; set; } = "";
    public string Subtitle { get; set; } = "";
    public string? CompanyInn { get; set; }
}

public sealed class StoredFile
{
    public Guid Id { get; set; }
    public Guid OwnerUserId { get; set; }
    public string FileName { get; set; } = "";
    public long Size { get; set; }
    public string MimeType { get; set; } = "";
    public string StoragePath { get; set; } = "";
    public DateTime UploadedAt { get; set; }
}

/// <summary>Журнал уже выполненных команд: повтор с тем же Idempotency-Key не создаёт дубликатов.</summary>
public sealed class OperationRecord
{
    public Guid UserId { get; set; }
    public string Key { get; set; } = "";
    public Guid ApplicationId { get; set; }
    public int ResultVersion { get; set; }
    public DateTime CreatedAt { get; set; }
}
