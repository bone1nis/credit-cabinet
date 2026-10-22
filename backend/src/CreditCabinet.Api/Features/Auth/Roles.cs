using CreditCabinet.Domain.Common;
using CreditCabinet.Domain.Users;

namespace CreditCabinet.Api.Features.Auth;

public static class Roles
{
    public const string Client = "client";
    public const string BankAnalyst = "bank_analyst";
    public static string Of(UserRole role) => Snake.Name(role);
}
