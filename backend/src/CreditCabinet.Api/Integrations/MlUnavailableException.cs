namespace CreditCabinet.Api.Integrations;

/// <summary>Внешний сервис недоступен, ответил ошибкой или нарушил контракт. Заявка при этом не теряется.</summary>
public sealed class MlUnavailableException(string message, Exception? inner = null) : Exception(message, inner);
