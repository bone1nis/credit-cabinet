namespace CreditCabinet.Api.Configuration;

public sealed class PipelineOptions
{
    /// <summary>Фоновый обработчик: повтор шагов после сбоя ML, черновики ИИ, симулятор аналитика.</summary>
    public bool WorkerEnabled { get; set; } = true;
    public int WorkerIntervalSeconds { get; set; } = 5;
    public int RetryBaseSeconds { get; set; } = 10;
    public int RetryMaxSeconds { get; set; } = 120;
    public int AiDraftMaxAttempts { get; set; } = 3;
}
