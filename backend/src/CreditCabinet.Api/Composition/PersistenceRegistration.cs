using CreditCabinet.Api.Configuration;
using CreditCabinet.Api.Data;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace CreditCabinet.Api.Composition;

public static class PersistenceRegistration
{
    public static IServiceCollection AddPersistence(this IServiceCollection services, IConfiguration cfg)
    {
        var database = cfg.GetSection("Database").Get<DatabaseOptions>() ?? new();

        if (database.Provider.Equals("Postgres", StringComparison.OrdinalIgnoreCase))
            services.AddDbContext<AppDbContext>(o => o.UseNpgsql(database.ConnectionString));
        else
        {
            EnsureSqliteDirectory(database.ConnectionString);
            services.AddDbContext<AppDbContext>(o => o.UseSqlite(database.ConnectionString));
        }

        return services;
    }

    private static void EnsureSqliteDirectory(string connectionString)
    {
        var source = new SqliteConnectionStringBuilder(connectionString).DataSource;
        if (string.IsNullOrEmpty(source) || source.StartsWith("file:", StringComparison.Ordinal) || source == ":memory:") return;
        var directory = Path.GetDirectoryName(Path.GetFullPath(source));
        if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
    }
}
