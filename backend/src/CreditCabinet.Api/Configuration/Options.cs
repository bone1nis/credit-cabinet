using CreditCabinet.Domain;

namespace CreditCabinet.Api.Configuration;

public sealed class DatabaseOptions
{
    /// <summary>Sqlite (локальный запуск без Docker) или Postgres (docker-compose).</summary>
    public string Provider { get; set; } = "Sqlite";
    public string ConnectionString { get; set; } = "Data Source=data/credit-cabinet.db";
}

public sealed class AuthOptions
{
    /// <summary>Ключ подписи токенов. Значение по умолчанию — только для демо: в Production задайте своё (Auth__JwtKey).</summary>
    public string JwtKey { get; set; } = DefaultKey;
    public const string DefaultKey = "demo-only-key-change-me-in-production-0123456789";
    public string Issuer { get; set; } = "credit-cabinet";
    public int TokenHours { get; set; } = 12;
    public List<SeedUser> Users { get; set; } = [];
}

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

public sealed class ServiceEndpoint
{
    public string BaseUrl { get; set; } = "";
    public int TimeoutSeconds { get; set; } = 2;
}

public sealed class AssistantOptions
{
    /// <summary>Disabled — LLM не подключена, черновик решения строят правила; Http — ml-assistant (Ollama и др.).</summary>
    public string Mode { get; set; } = "Disabled";
    public string BaseUrl { get; set; } = "";
    public int TimeoutSeconds { get; set; } = 30;
    /// <summary>Если LLM недоступна или ответила негодным решением — построить черновик правилами (с пометкой source = rules).</summary>
    public bool FallbackToRules { get; set; } = true;
}

public sealed class IntegrationsOptions
{
    /// <summary>Stub — встроенные заглушки (backend работает без ML); Http — настоящие ml-services и ml-scoring.
    /// В режиме Http при ошибке сервиса заглушки не подставляются.</summary>
    public string Mode { get; set; } = "Stub";
    /// <summary>ml-services: моки ЕГРЮЛ/ФНС, БКИ, подбор продукта.</summary>
    public ServiceEndpoint Services { get; set; } = new() { BaseUrl = "http://localhost:8001", TimeoutSeconds = 2 };
    /// <summary>ml-scoring: скоринг.</summary>
    public ServiceEndpoint Scoring { get; set; } = new() { BaseUrl = "http://localhost:8002", TimeoutSeconds = 2 };
    public AssistantOptions Assistant { get; set; } = new() { BaseUrl = "http://localhost:8003" };
}

/// <summary>Необязательное извлечение полей из документов; независимо от скоринга и ассистента.</summary>
public sealed class DocumentExtractionOptions
{
    public string Mode { get; set; } = "Disabled";
    public string BaseUrl { get; set; } = "http://localhost:8001";
    public int TimeoutSeconds { get; set; } = 60;
}

public sealed class StorageOptions
{
    public string Path { get; set; } = "data/files";
    public long MaxFileBytes { get; set; } = 20 * 1024 * 1024;
    public int DownloadLinkMinutes { get; set; } = 10;
}

public sealed class SimulatorOptions
{
    /// <summary>Автоматический «сотрудник банка»: принимает черновик ИИ по заявкам в ручной проверке.</summary>
    public bool Enabled { get; set; }
    /// <summary>Сколько секунд заявка ждёт живого аналитика, прежде чем её возьмёт симулятор.</summary>
    public int DelaySeconds { get; set; } = 20;
}

public sealed class DemoOptions
{
    public bool SeedDemoData { get; set; } = true;
    /// <summary>Разрешает POST /api/demo/reset. В реальной эксплуатации выключить.</summary>
    public bool AllowReset { get; set; } = true;
    /// <summary>Принимать демонстрационные вложения без файла («Заполнить тестовыми данными»).</summary>
    public bool AllowDemoAttachments { get; set; } = true;
}

public sealed class PipelineOptions
{
    /// <summary>Фоновый обработчик: повтор шагов после сбоя ML, черновики ИИ, симулятор аналитика.</summary>
    public bool WorkerEnabled { get; set; } = true;
    public int WorkerIntervalSeconds { get; set; } = 5;
    public int RetryBaseSeconds { get; set; } = 10;
    public int RetryMaxSeconds { get; set; } = 120;
    public int AiDraftMaxAttempts { get; set; } = 3;
}

public sealed class CorsOptions
{
    public List<string> Origins { get; set; } = [];
}

/// <summary>Продукт из конфигурации: условия задаёт аналитик, в коде их нет.</summary>
public sealed class LoanProductOptions
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public long MinAmount { get; set; }
    public long MaxAmount { get; set; }
    public int MinTerm { get; set; }
    public int MaxTerm { get; set; }
    /// <summary>Годовая ставка для расчёта платежа (0.19 = 19%).</summary>
    public double Rate { get; set; }
    public List<DocumentKey> RequiredDocuments { get; set; } = [];
    public List<DocumentKey> OptionalDocuments { get; set; } = [];
    public List<string> Purposes { get; set; } = [];
    public string ForText { get; set; } = "";
    public string Note { get; set; } = "";

    public LoanProduct ToProduct() =>
        new(Id, Name, MinAmount, MaxAmount, MinTerm, MaxTerm, Rate, RequiredDocuments, OptionalDocuments, Purposes);
}
