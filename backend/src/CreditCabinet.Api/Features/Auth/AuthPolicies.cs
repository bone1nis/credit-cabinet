namespace CreditCabinet.Api.Features.Auth;

/// <summary>Имена политик авторизации и ограничения частоты, общие для эндпоинтов и регистрации сервисов.</summary>
public static class AuthPolicies
{
    public const string LoginLimit = "login";
    public const string Client = "Client";
    public const string Analyst = "Analyst";
    public const string Any = "Any";
}
