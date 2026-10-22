namespace CreditCabinet.Api.Configuration;

public sealed class DemoOptions
{
    public bool SeedDemoData { get; set; } = true;
    /// <summary>Разрешает POST /api/demo/reset. В реальной эксплуатации выключить.</summary>
    public bool AllowReset { get; set; } = true;
    /// <summary>Принимать демонстрационные вложения без файла («Заполнить тестовыми данными»).</summary>
    public bool AllowDemoAttachments { get; set; } = true;
}
