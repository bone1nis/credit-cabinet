using System.Text.Json.Serialization;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Applications;

[JsonConverter(typeof(SnakeEnumConverter<AttachmentOrigin>))]
public enum AttachmentOrigin
{
    Application,
    StatementAutofill,
    Requested,
    /// <summary>Выписка из оборотов по счёту в Альфа-Банке (по ИНН компании), а не загруженный клиентом файл.</summary>
    BankTurnover,
}
