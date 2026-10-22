using System.Globalization;
using CreditCabinet.Domain.Catalog;
using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Decisioning;

namespace CreditCabinet.Domain.Applications;

/// <summary>Серверная проверка анкеты. Тексты ошибок совпадают с frontend (docs/02 handoff).</summary>
public static class ApplicationValidator
{
    public static string Rub(long value) =>
        value.ToString("N0", CultureInfo.GetCultureInfo("ru-RU")).Replace(' ', ' ').Replace(' ', ' ') + " ₽";

    public static string Digits(string? value) => new((value ?? "").Where(char.IsDigit).ToArray());

    /// <summary>Минимальные ограничения, без которых данные нельзя даже сохранить как черновик.</summary>
    public static void EnsureDraftSane(ApplicationForm form, IReadOnlyCollection<ApplicationDocument> documents)
    {
        var e = new Dictionary<string, string>();
        if (form.Amount is < 0 or > 1_000_000_000_000) e["amount"] = "Сумма вне допустимого диапазона";
        if (form.Term is < 0 or > 600) e["term"] = "Срок вне допустимого диапазона";
        foreach (var (name, value) in new[]
                 {
                     ("purpose", form.Purpose), ("what", form.What), ("inn", form.Inn), ("contactName", form.ContactName),
                     ("position", form.Position), ("phone", form.Phone),
                 })
        {
            if (value is null || value.Length > 2000) e[name] = "Слишком длинное значение";
        }
        foreach (var (name, value) in new[] { ("revenue", form.Revenue), ("expenses", form.Expenses), ("debt", form.Debt), ("payments", form.Payments), ("purchaseCost", form.PurchaseCost), ("ownFunds", form.OwnFunds) })
        {
            if (value is < 0 or > 1_000_000_000_000) e[name] = "Сумма вне допустимого диапазона";
        }
        if (documents.Select(d => d.Key).Distinct().Count() != documents.Count) e["documents"] = "Документ приложен дважды";
        if (e.Count > 0) throw DomainException.Validation(e);
    }

    /// <summary>Шаги 1–3 анкеты и согласие. Документы проверяет этап «Проверка полноты».</summary>
    public static Dictionary<string, string> ValidateSubmission(ApplicationForm form, LoanProduct product)
    {
        var e = new Dictionary<string, string>();

        if (form.Amount is null or 0) e["amount"] = "Укажите сумму кредита";
        else if (form.Amount < product.MinAmount || form.Amount > product.MaxAmount)
            e["amount"] = $"Для продукта «{product.Name}» — от {Rub(product.MinAmount)} до {Rub(product.MaxAmount)}";
        if (form.Term is null or 0) e["term"] = "Укажите срок в месяцах";
        else if (form.Term < product.MinTerm || form.Term > product.MaxTerm)
            e["term"] = $"Срок — от {product.MinTerm} до {product.MaxTerm} месяцев";
        if (!product.Purposes.Contains(form.Purpose)) e["purpose"] = "Выберите цель кредита";
        if (form.What.Trim().Length < 5) e["what"] = "Опишите, на что пойдут деньги: хватит одного предложения";

        var inn = Digits(form.Inn);
        if (inn.Length is not (10 or 12)) e["inn"] = "ИНН — 10 цифр для организации или 12 для ИП";
        else if (form.Company is null) e["company"] = "Найдите компанию по ИНН или заполните данные вручную";
        else if (form.Company.Source == CompanySource.Manual)
        {
            if (string.IsNullOrWhiteSpace(form.Company.Name)) e["companyName"] = "Укажите название компании";
            if (string.IsNullOrWhiteSpace(form.Company.Okved)) e["companyOkved"] = "Укажите основной ОКВЭД";
            if (string.IsNullOrWhiteSpace(form.Company.Address)) e["companyAddress"] = "Укажите юридический адрес";
            if (!string.IsNullOrEmpty(form.Company.RegisteredAt) && !IsValidDate(form.Company.RegisteredAt))
                e["registeredAt"] = "Дата в формате ДД.ММ.ГГГГ";
        }
        if (string.IsNullOrWhiteSpace(form.ContactName)) e["contactName"] = "Укажите ФИО контактного лица";
        if (string.IsNullOrWhiteSpace(form.Position)) e["position"] = "Укажите должность";
        if (Digits(form.Phone).Length != 11) e["phone"] = "Номер в формате +7 900 000-00-00";

        if (form.Revenue is null or 0) e["revenue"] = "Укажите выручку за 12 месяцев";
        if (form.Expenses is null) e["expenses"] = "Укажите расходы за 12 месяцев";
        if (form.Debt is null) e["debt"] = "Если кредитов и лизинга нет, укажите 0";
        if (form.Payments is null) e["payments"] = "Если платежей нет, укажите 0";

        if (!form.Consent) e["consent"] = "Без согласия банк не сможет проверить кредитную историю";
        return e;
    }

    public static bool IsValidDate(string value) =>
        DateTime.TryParseExact(value, "dd.MM.yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out _);

    public static DateTime? ParseDate(string value) =>
        DateTime.TryParseExact(value, ["dd.MM.yyyy", "yyyy-MM-dd"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d
            : null;

    public const int MinCommentCounterOffer = 20;
    public const int MinCommentRequestDocuments = 15;
    public const int MinCommentDecline = 20;
    public const int MinCommentApprove = 10;

    /// <summary>Проверка решения аналитика (docs/01 handoff, окна «Предложить другие условия» и др.).</summary>
    public static Dictionary<string, string> ValidateDecision(ApplicationForm form, LoanProduct product, DecisionOutcome outcome)
    {
        var e = new Dictionary<string, string>();
        var requested = form.Amount ?? 0;
        var comment = outcome.Comment.Trim();

        switch (outcome.Kind)
        {
            case DecisionKind.CounterOffer:
                if (outcome.Amount is null or 0) e["amount"] = "Укажите сумму";
                else if (outcome.Amount > requested) e["amount"] = $"Сумма не может быть больше запрошенной — {Rub(requested)}";
                else if (outcome.Amount == requested && outcome.Term == form.Term) e["amount"] = "Условия не отличаются от запрошенных: уменьшите сумму или измените срок";
                else if (outcome.Amount < product.MinAmount) e["amount"] = $"Не меньше {Rub(product.MinAmount)} для этого продукта";
                if (outcome.Term is null or 0) e["term"] = "Укажите срок";
                else if (outcome.Term < product.MinTerm || outcome.Term > product.MaxTerm)
                    e["term"] = $"Срок — от {product.MinTerm} до {product.MaxTerm} месяцев";
                if (outcome.OfferReason is null) e["reason"] = "Укажите причину для клиента";
                if (comment.Length < MinCommentCounterOffer)
                    e["comment"] = $"Добавьте комментарий не короче {MinCommentCounterOffer} символов — без него клиенту непонятна причина";
                break;
            case DecisionKind.RequestDocuments:
                if (outcome.Documents is not { Count: > 0 } || outcome.Documents.Any(k => !DocumentCatalog.RequestableByAnalyst.Contains(k)))
                    e["documents"] = "Выберите хотя бы один документ";
                if (comment.Length < MinCommentRequestDocuments)
                    e["comment"] = "Напишите, зачем нужен документ, — клиент увидит этот текст";
                break;
            case DecisionKind.Decline:
                if (outcome.DeclineReasons is not { Count: > 0 }) e["reasons"] = "Выберите хотя бы одну причину";
                if (comment.Length < MinCommentDecline)
                    e["comment"] = $"Добавьте комментарий не короче {MinCommentDecline} символов — клиент увидит его вместе с причинами";
                break;
            case DecisionKind.Approve:
                if (comment.Length < MinCommentApprove) e["comment"] = $"Добавьте комментарий не короче {MinCommentApprove} символов";
                break;
        }
        return e;
    }
}
