namespace CreditCabinet.Api.Common;

/// <summary>Идентификатор, выданный сервером (черновик заявки, операция).</summary>
public sealed record IdResponse(Guid Id);

public sealed record HealthResponse(string Status);
