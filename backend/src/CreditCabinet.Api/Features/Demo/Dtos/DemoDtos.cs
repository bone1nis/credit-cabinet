namespace CreditCabinet.Api.Features.Demo.Dtos;

public sealed record SimulatorRunResponse(int Processed, int Skipped, List<string> Numbers);

public sealed record GenerateRequest(int? Count);

public sealed record ResetRequest(bool EmptyClient);
