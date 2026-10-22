using CreditCabinet.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace CreditCabinet.Api.Features.Applications;

public static class ApplicationNumbers
{
    /// <summary>Порядковый номер и номер для людей (КЗ-2026-10501). Уникальность дополнительно держит индекс БД.</summary>
    public static async Task<(int Seq, string Number)> NextAsync(AppDbContext db, DateTime now, CancellationToken ct)
    {
        var seq = (await db.Applications.MaxAsync(a => (int?)a.Seq, ct) ?? 0) + 1;
        return (seq, $"КЗ-{now.Year}-{10500 + seq}");
    }
}
