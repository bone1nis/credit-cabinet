namespace CreditCabinet.Domain;

public enum DomainErrorKind
{
    Validation,
    NotFound,
    VersionConflict,
    InvalidStatus,
    OfferExpired,
    Forbidden,
}

/// <summary>Нарушение бизнес-правила. Текст — для пользователя, на русском.</summary>
public sealed class DomainException : Exception
{
    public DomainErrorKind Kind { get; }
    public IReadOnlyDictionary<string, string>? Fields { get; }

    public DomainException(DomainErrorKind kind, string message, IReadOnlyDictionary<string, string>? fields = null)
        : base(message)
    {
        Kind = kind;
        Fields = fields;
    }

    public static DomainException Validation(IReadOnlyDictionary<string, string> fields) =>
        new(DomainErrorKind.Validation, fields.Values.First(), fields);

    public static DomainException Validation(string field, string message) =>
        Validation(new Dictionary<string, string> { [field] = message });

    public static DomainException InvalidStatus(string message) => new(DomainErrorKind.InvalidStatus, message);

    public static DomainException NotFound(string message) => new(DomainErrorKind.NotFound, message);
}
