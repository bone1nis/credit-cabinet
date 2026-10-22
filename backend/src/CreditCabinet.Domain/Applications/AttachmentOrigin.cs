using System.Text.Json.Serialization;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Domain.Applications;

[JsonConverter(typeof(SnakeEnumConverter<AttachmentOrigin>))]
public enum AttachmentOrigin
{
    Application,
    StatementAutofill,
    Requested,
}
