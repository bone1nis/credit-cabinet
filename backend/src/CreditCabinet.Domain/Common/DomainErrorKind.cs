namespace CreditCabinet.Domain.Common;

public enum DomainErrorKind
{
    Validation,
    NotFound,
    VersionConflict,
    InvalidStatus,
    OfferExpired,
    Forbidden,
}
