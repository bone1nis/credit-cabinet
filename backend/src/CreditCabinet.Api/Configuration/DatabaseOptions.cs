namespace CreditCabinet.Api.Configuration;

public sealed class DatabaseOptions
{
    /// <summary>Sqlite (локальный запуск без Docker) или Postgres (docker-compose).</summary>
    public string Provider { get; set; } = "Sqlite";
    public string ConnectionString { get; set; } = "Data Source=data/credit-cabinet.db";
}
