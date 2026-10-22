using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Catalog;

namespace CreditCabinet.Domain.Pricing;

public static class LoanMath
{
    /// <summary>Аннуитетный платёж. <paramref name="annualRate"/> — годовая ставка (0.19).</summary>
    public static double Annuity(long amount, int termMonths, double annualRate)
    {
        if (amount <= 0 || termMonths <= 0) return 0;
        if (annualRate == 0) return (double)amount / termMonths;
        var r = annualRate / 12;
        return amount * r / (1 - Math.Pow(1 + r, -termMonths));
    }

    /// <summary>Сумма, соответствующая заданному платежу; обратный аннуитет без округления до продуктового шага.</summary>
    public static double PrincipalForPayment(double payment, int termMonths, double annualRate)
    {
        if (payment <= 0 || termMonths <= 0) return 0;
        if (annualRate == 0) return payment * termMonths;
        var r = annualRate / 12;
        return payment * (1 - Math.Pow(1 + r, -termMonths)) / r;
    }

    /// <summary>Чистый денежный поток в месяц: (выручка − расходы) / 12.</summary>
    public static double? MonthlyNet(ApplicationForm form) =>
        form.Revenue is null || form.Expenses is null ? null : (form.Revenue.Value - form.Expenses.Value) / 12.0;

    /// <summary>Долговая нагрузка: (новый платёж + текущие платежи) / чистый поток.</summary>
    public static double? DebtLoad(double newPayment, ApplicationForm form)
    {
        var net = MonthlyNet(form);
        if (net is null or <= 0 || form.Payments is null) return null;
        return (newPayment + form.Payments.Value) / net.Value;
    }

    public static double? AmountToRevenue(ApplicationForm form) =>
        form.Revenue is > 0 && form.Amount is > 0 ? (double)form.Amount.Value / form.Revenue.Value : null;

    public static double RequestedPayment(ApplicationForm form, LoanProduct product) =>
        Annuity(form.Amount ?? 0, form.Term ?? 0, product.Rate);

    /// <summary>
    /// Подсказка встречного предложения (docs/04 handoff): срок +12 мес. в пределах продукта,
    /// сумма под нагрузку не выше <paramref name="dtiLimit"/>, округление вниз до 100 000.
    /// </summary>
    public static (long Amount, int Term) SuggestCounterOffer(ApplicationForm form, LoanProduct product, double dtiLimit)
    {
        var requested = form.Amount ?? 0;
        var term = Math.Min(product.MaxTerm, Math.Max(product.MinTerm, (form.Term ?? 0) + 12));
        var net = MonthlyNet(form) ?? 0;
        var target = net * dtiLimit - (form.Payments ?? 0);
        static long Floor100k(double x) => (long)(Math.Floor(x / 100_000) * 100_000);
        var raw = target > 0
            ? Floor100k(PrincipalForPayment(target, term, product.Rate))
            : Floor100k(requested * 0.8);
        var amount = Math.Max(product.MinAmount, Math.Min(raw, requested - 100_000));
        return (amount, term);
    }
}
