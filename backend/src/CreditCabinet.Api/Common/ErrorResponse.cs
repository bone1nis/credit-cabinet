namespace CreditCabinet.Api.Common;

public sealed record ErrorResponse(string Code, string Message, IReadOnlyDictionary<string, string>? Fields = null);
