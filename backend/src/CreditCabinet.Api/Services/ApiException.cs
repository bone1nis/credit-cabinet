namespace CreditCabinet.Api.Services;

/// <summary>Ошибка уровня HTTP, которой нет в домене (нет заголовка, неверный файл, нет авторизации).</summary>
public sealed class ApiException(int status, string code, string message) : Exception(message)
{
    public int Status { get; } = status;
    public string Code { get; } = code;

    public static ApiException PreconditionRequired(string header) =>
        new(StatusCodes.Status428PreconditionRequired, "precondition_required", $"Нужен заголовок {header}.");
}
