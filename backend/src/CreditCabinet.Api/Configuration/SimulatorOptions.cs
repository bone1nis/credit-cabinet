namespace CreditCabinet.Api.Configuration;

public sealed class SimulatorOptions
{
    /// <summary>Автоматический «сотрудник банка»: принимает черновик ИИ по заявкам в ручной проверке.</summary>
    public bool Enabled { get; set; }
    /// <summary>Сколько секунд заявка ждёт живого аналитика, прежде чем её возьмёт симулятор.</summary>
    public int DelaySeconds { get; set; } = 20;
}
