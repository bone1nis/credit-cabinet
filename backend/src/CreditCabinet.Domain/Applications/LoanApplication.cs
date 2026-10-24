using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Domain.Navigator;
using CreditCabinet.Domain.Pricing;
using CreditCabinet.Domain.Risk;

namespace CreditCabinet.Domain.Applications;

/// <summary>
/// Заявка — агрегат. Все изменения состояния идут через методы: они проверяют статусную машину
/// и пишут историю (кто, когда, из какого статуса в какой, комментарий).
/// Свойства Form/Documents/Offer/... хранятся в БД как JSON.
/// </summary>
public sealed class LoanApplication
{
    public const string ClientActor = "Клиент";
    public const string SystemActor = "Система";

    private LoanApplication() { }

    public Guid Id { get; private set; }
    public int Seq { get; private set; }
    public string Number { get; private set; } = "";
    /// <summary>Владелец-клиент. null — служебная заявка очереди банка (демо-данные).</summary>
    public Guid? OwnerUserId { get; private set; }
    public string Product { get; private set; } = "";
    public ApplicationStatus Status { get; private set; }
    /// <summary>Растёт на каждое изменение; токен оптимистичной блокировки и основа If-Match.</summary>
    public int Version { get; private set; }
    public int Step { get; private set; } = 1;
    public int MaxStep { get; private set; } = 1;
    public DateTime CreatedAt { get; private set; }
    public DateTime UpdatedAt { get; private set; }
    public DateTime? SubmittedAt { get; private set; }

    public ApplicationForm Form { get; private set; } = new();
    public List<ApplicationDocument> Documents { get; private set; } = [];
    public Offer? Offer { get; private set; }
    public Decline? Decline { get; private set; }
    public DocumentRequest? DocumentRequest { get; private set; }
    public EnrichmentSnapshot? Enrichment { get; private set; }
    public ScoringSnapshot? Scoring { get; private set; }
    public AiDraft? AiDraft { get; private set; }
    public int AiDraftAttempts { get; private set; }
    /// <summary>Какие правила сработали в последнем автоматическом решении.</summary>
    public List<string> DecisionTrace { get; private set; } = [];
    public ProcessingState? Processing { get; private set; }
    public NavigatorData? Navigator { get; private set; }

    public List<StatusHistoryEntry> History { get; private set; } = [];

    public static LoanApplication CreateDraft(
        Guid id, int seq, string number, Guid? ownerUserId, LoanProduct product, ApplicationForm? prefill, DateTime now)
    {
        var app = new LoanApplication
        {
            Id = id,
            Seq = seq,
            Number = number,
            OwnerUserId = ownerUserId,
            Product = product.Id,
            Status = ApplicationStatus.Draft,
            CreatedAt = now,
            UpdatedAt = now,
            Form = prefill ?? new ApplicationForm(),
        };
        app.History.Add(new StatusHistoryEntry
        {
            ApplicationId = id, At = now, Actor = ClientActor, From = null, To = ApplicationStatus.Draft,
            Text = "Создан черновик заявки",
        });
        return app;
    }

    /// <summary>Служебная заявка очереди банка: создаётся сразу в нужном статусе (демо-данные).</summary>
    public static LoanApplication CreateSeeded(
        Guid id, int seq, string number, Guid? ownerUserId, LoanProduct product, ApplicationForm form,
        ApplicationStatus status, DateTime submittedAt, string actor, string text)
    {
        var app = new LoanApplication
        {
            Id = id, Seq = seq, Number = number, OwnerUserId = ownerUserId, Product = product.Id, Status = status,
            Version = 1, Step = 5, MaxStep = 5, CreatedAt = submittedAt, UpdatedAt = submittedAt, SubmittedAt = submittedAt,
            Form = form,
        };
        app.History.Add(new StatusHistoryEntry { ApplicationId = id, At = submittedAt, Actor = ClientActor, From = null, To = ApplicationStatus.Submitted, Text = "Заявка поступила" });
        app.History.Add(new StatusHistoryEntry { ApplicationId = id, At = submittedAt, Actor = actor, From = ApplicationStatus.Submitted, To = status, Text = text });
        return app;
    }

    // ---------- Действия клиента ----------

    public void SaveDraft(DraftPayload payload, LoanCatalog catalog, DateTime now)
    {
        RequireStatus("Изменять можно только черновик. Заявка уже отправлена.", ApplicationStatus.Draft);
        var product = catalog.Require(payload.Product);
        ApplicationValidator.EnsureDraftSane(payload.Form, payload.Documents);
        Product = product.Id;
        Form = payload.Form;
        // Смена продукта сбрасывает цель, если её нет в списке нового продукта (docs/01 handoff).
        if (!product.Purposes.Contains(Form.Purpose)) Form = Form with { Purpose = "" };
        Documents = payload.Documents.Where(d => product.AllDocuments.Contains(d.Key)).ToList();
        Step = Math.Clamp(payload.Step, 1, 5);
        MaxStep = Math.Max(Math.Clamp(payload.MaxStep, 1, 5), Step);
        Touch(now);
    }

    public void Submit(LoanCatalog catalog, DateTime now)
    {
        RequireStatus("Заявка уже отправлена.", ApplicationStatus.Draft);
        var errors = ApplicationValidator.ValidateSubmission(Form, catalog.Require(Product));
        if (errors.Count > 0) throw DomainException.Validation(errors);
        SubmittedAt = now;
        Advance(ApplicationStatus.Submitted, ClientActor, "Заявка отправлена в банк", now);
    }

    public void ProvideDocuments(IReadOnlyDictionary<DocumentKey, ApplicationDocument> files, DateTime now)
    {
        RequireStatus("Банк сейчас не запрашивает документы.", ApplicationStatus.NeedDocs);
        var request = DocumentRequest ?? throw DomainException.InvalidStatus("Банк сейчас не запрашивает документы.");
        if (request.Documents.Any(k => !files.ContainsKey(k)))
            throw DomainException.Validation("documents", "Загрузите все запрошенные документы.");

        foreach (var key in request.Documents)
        {
            Documents.RemoveAll(d => d.Key == key);
            Documents.Add(files[key] with { Key = key, Origin = AttachmentOrigin.Requested });
        }
        var names = DocumentCatalog.ShortList(request.Documents);
        var returnTo = request.ReturnTo;
        DocumentRequest = null;
        Advance(
            returnTo,
            ClientActor,
            returnTo == ApplicationStatus.ManualReview
                ? $"Загружены документы: {names}. Заявка вернулась специалисту"
                : $"Загружены документы: {names}. Продолжаем проверку",
            now);
    }

    public void RespondToOffer(OfferAnswer answer, DateTime now)
    {
        RequireStatus("Сейчас нет предложения, на которое можно ответить.", ApplicationStatus.CounterOffer, ApplicationStatus.Approved);
        var offer = Offer ?? throw DomainException.InvalidStatus("Условия не найдены.");
        if (offer.ValidUntil < now)
            throw new DomainException(DomainErrorKind.OfferExpired, "Срок предложения истёк. Обратитесь в банк.");

        if (answer == OfferAnswer.Accept)
            Advance(ApplicationStatus.Signing, ClientActor,
                $"Клиент принял условия: {ApplicationValidator.Rub(offer.Amount)} на {offer.Term} мес.", now);
        else
            Advance(ApplicationStatus.Closed, ClientActor, "Клиент отказался от предложения. Заявка закрыта", now);
    }

    /// <summary>Имитация подписания договора и выдачи денег (в ТЗ их можно имитировать).</summary>
    public void SignAndIssue(DateTime now)
    {
        RequireStatus("Подписать можно только договор по принятому предложению.", ApplicationStatus.Signing);
        Advance(ApplicationStatus.Issued, ClientActor, "Договор подписан (имитация), деньги зачислены на счёт (имитация)", now);
    }

    // ---------- Решение: аналитик или система ----------

    /// <summary>Применяет решение. Допустимо из «Ручной проверки» (аналитик) и «Кредитного решения» (система).</summary>
    public void ApplyOutcome(DecisionOutcome outcome, string actor, DecisionRules rules, DateTime now, RateQuote? quote = null)
    {
        RequireStatus("Заявка уже обработана. Обновите данные.", ApplicationStatus.ManualReview, ApplicationStatus.Decision);
        var comment = outcome.Comment.Trim();
        var validUntil = now.AddDays(rules.OfferValidDays);

        switch (outcome.Kind)
        {
            case DecisionKind.CounterOffer:
                Offer = new Offer
                {
                    Amount = outcome.Amount ?? 0, Term = outcome.Term ?? 0, Reason = outcome.OfferReason,
                    Comment = comment, ValidUntil = validUntil,
                }.WithRate(quote);
                Advance(ApplicationStatus.CounterOffer, actor,
                    $"Предложены другие условия: {ApplicationValidator.Rub(Offer.Amount)} на {Offer.Term} мес."
                    + (outcome.OfferReason is { } r ? $" Причина: {OfferReasonText(r).ToLowerInvariant()}" : ""), now);
                break;
            case DecisionKind.Approve:
                Offer = new Offer
                {
                    Amount = Form.Amount ?? 0, Term = Form.Term ?? 0, Reason = null, Comment = comment, ValidUntil = validUntil,
                }.WithRate(quote);
                Advance(ApplicationStatus.Approved, actor,
                    $"Заявка одобрена на запрошенных условиях: {ApplicationValidator.Rub(Offer.Amount)} на {Offer.Term} мес.", now);
                break;
            case DecisionKind.RequestDocuments:
                var docs = (outcome.Documents ?? []).Distinct().ToList();
                DocumentRequest = new DocumentRequest
                {
                    Documents = docs, Comment = comment, RequestedAt = now,
                    ReturnTo = Status == ApplicationStatus.ManualReview ? ApplicationStatus.ManualReview : ApplicationStatus.Completeness,
                };
                Advance(ApplicationStatus.NeedDocs, actor, $"Запрошены документы: {DocumentCatalog.ShortList(docs)}", now);
                break;
            case DecisionKind.Decline:
                var reasons = (outcome.DeclineReasons ?? []).Distinct().ToList();
                Decline = new Decline { Reasons = reasons, Comment = comment };
                Advance(ApplicationStatus.Declined, actor,
                    $"Отказ. Причины: {string.Join("; ", reasons.Select(r => DeclineReasonText(r).ToLowerInvariant()))}", now);
                break;
        }
    }

    // ---------- Шаги автоматической обработки ----------

    /// <summary>Этап «Проверка полноты»: не хватает обязательных документов → клиенту нужно их дозагрузить.</summary>
    public void RequestMissingDocuments(IReadOnlyList<DocumentKey> documents, DateTime now)
    {
        RequireStatus("Проверка полноты уже пройдена.", ApplicationStatus.Completeness);
        DocumentRequest = new DocumentRequest
        {
            Documents = documents.ToList(),
            Comment = "Для рассмотрения заявки не хватает обязательных документов. Загрузите их, и проверка продолжится.",
            RequestedAt = now,
            ReturnTo = ApplicationStatus.Completeness,
        };
        Advance(ApplicationStatus.NeedDocs, SystemActor, $"Не хватает обязательных документов: {DocumentCatalog.ShortList(documents)}", now);
    }

    /// <summary>Только для демонстрационных данных: условия решения у служебных заявок очереди.</summary>
    public void AttachSeedDetails(Offer? offer, Decline? decline, DocumentRequest? request)
    {
        Offer = offer;
        Decline = decline;
        DocumentRequest = request;
    }

    public IReadOnlyList<DocumentKey> MissingRequiredDocuments(LoanProduct product) =>
        product.RequiredDocuments.Where(k => Documents.All(d => d.Key != k)).ToList();

    public void Advance(ApplicationStatus to, string actor, string text, DateTime now)
    {
        StatusMachine.EnsureMove(Status, to);
        History.Add(new StatusHistoryEntry { ApplicationId = Id, At = now, Actor = actor, From = Status, To = to, Text = text });
        Status = to;
        Touch(now);
    }

    /// <summary>Запись в историю без смены статуса, например «сервис временно недоступен».</summary>
    public void Note(string actor, string text, DateTime now)
    {
        History.Add(new StatusHistoryEntry { ApplicationId = Id, At = now, Actor = actor, From = Status, To = Status, Text = text });
        Touch(now);
    }

    /// <summary>Только для подготовки данных в тестах: подменяет анкету в любом статусе, минуя правила и историю.</summary>
    internal void ReplaceForm(ApplicationForm form) => Form = form;

    public void SetEnrichment(EnrichmentSnapshot snapshot) => Enrichment = snapshot;
    public void SetScoring(ScoringSnapshot? snapshot) => Scoring = snapshot;
    public void SetNavigator(NavigatorSnapshot snapshot)
    {
        var data = Navigator ?? new NavigatorData();
        // Та же ревизия — пересчёт с тем же результатом: снимок заменяется на месте, копии в историю не копим.
        var previous = data.Current is { } last && last.Revision != snapshot.Revision ? [.. data.Previous, last] : data.Previous;
        Navigator = data with { Current = snapshot, Previous = previous };
    }
    /// <summary>Фиксирует выбор клиента без смены статуса: заявку по-прежнему рассматривает сотрудник.</summary>
    public void RecordNavigatorResponse(NavigatorResponse response, string text, DateTime now)
    {
        RequireStatus("Выбор варианта доступен, пока заявку рассматривает специалист банка.", ApplicationStatus.ManualReview);
        Navigator ??= new NavigatorData();
        Navigator.Responses.Add(response);
        Note(ClientActor, text, now);
    }

    public void SetDecisionTrace(IEnumerable<string> trace) => DecisionTrace = trace.ToList();
    public void SetProcessing(ProcessingState? state) => Processing = state;

    /// <summary>Черновик для аналитика не меняет версию: он не должен ломать решение, которое аналитик уже готовит.</summary>
    public void SetAiDraft(AiDraft draft)
    {
        RequireStatus("Черновик решения нужен только для заявки в ручной проверке.", ApplicationStatus.ManualReview);
        AiDraft = draft;
    }

    public void RegisterAiDraftAttempt() => AiDraftAttempts++;

    // ---------- Служебное ----------

    private void Touch(DateTime now)
    {
        Version++;
        UpdatedAt = now;
    }

    private void RequireStatus(string message, params ApplicationStatus[] allowed)
    {
        if (!allowed.Contains(Status)) throw DomainException.InvalidStatus(message);
    }

    public static string OfferReasonText(OfferReason reason) => reason switch
    {
        OfferReason.Revenue => "Сумма велика относительно выручки",
        OfferReason.Dti => "Высокая долговая нагрузка",
        OfferReason.History => "Небольшая кредитная история",
        _ => reason.ToString(),
    };

    public static string DeclineReasonText(DeclineReason reason) => reason switch
    {
        DeclineReason.Revenue => "Сумма несоразмерна выручке",
        DeclineReason.Dti => "Высокая долговая нагрузка",
        DeclineReason.History => "Недостаточная кредитная история",
        DeclineReason.Documents => "Недостаточно данных для решения",
        DeclineReason.CompanyStatus => "Компания ликвидирована, ликвидируется или в банкротстве",
        DeclineReason.Overdue => "Текущая просрочка больше допустимой",
        DeclineReason.BusinessAge => "Бизнесу меньше минимального срока",
        DeclineReason.LowScore => "Оценка риска ниже порога банка",
        _ => reason.ToString(),
    };
}
