namespace CreditCabinet.Api.Configuration;

/// <summary>Тестовая учётная запись. Регистрации нет: клиент уже заведён в системе (ответ организаторов).</summary>
public sealed class SeedUser
{
    public string Email { get; set; } = "";
    public string Password { get; set; } = "";
    /// <summary>client или bank_analyst. Строка, а не enum: биндер конфигурации не понимает snake_case и молча пропускает запись.</summary>
    public string Role { get; set; } = "client";
    public string DisplayName { get; set; } = "";
    public string Subtitle { get; set; } = "";
    public string? CompanyInn { get; set; }
}
