using System.Text.Json.Serialization;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Users;

[JsonConverter(typeof(SnakeEnumConverter<UserRole>))]
public enum UserRole
{
    Client,
    BankAnalyst,
}
