namespace CreditCabinet.Domain.Pricing;

public sealed record ScheduleRow(int Number, decimal Payment, decimal Principal, decimal Interest, decimal Balance);
