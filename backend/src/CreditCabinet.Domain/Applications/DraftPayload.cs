namespace CreditCabinet.Domain.Applications;

public sealed record DraftPayload(
    string Product,
    ApplicationForm Form,
    List<ApplicationDocument> Documents,
    int Step,
    int MaxStep);
