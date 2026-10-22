namespace CreditCabinet.Api.Integrations.Stubs;

public static class TestCompanyExtensions
{
    public static DateTime RegisteredAt(this TestCompany c, DateTime now) =>
        c.FixedRegisteredAt is { } fixedDate
            ? DateTime.ParseExact(fixedDate, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture)
            : now.AddMonths(-c.AgeMonths);
}
