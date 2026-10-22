using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace CreditCabinet.Api.Data;

/// <summary>
/// Только для `dotnet ef migrations add`: миграции пишутся под PostgreSQL. Подключение при генерации не открывается.
/// Sqlite (локальный запуск и тесты) по-прежнему создаётся целиком из модели.
/// </summary>
public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql("Host=localhost;Database=design_time_only").Options);
}
