using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Files;
using CreditCabinet.Domain.Operations;
using CreditCabinet.Domain.Users;
using Microsoft.EntityFrameworkCore;

namespace CreditCabinet.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<LoanApplication> Applications => Set<LoanApplication>();
    public DbSet<StatusHistoryEntry> StatusHistory => Set<StatusHistoryEntry>();
    public DbSet<StoredFile> Files => Set<StoredFile>();
    public DbSet<OperationRecord> Operations => Set<OperationRecord>();

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        configurationBuilder.Properties<DateTime>().HaveConversion<UtcDateTimeConverter>();
        configurationBuilder.Properties<DateTime?>().HaveConversion<NullableUtcDateTimeConverter>();
    }

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<User>(b =>
        {
            b.HasKey(u => u.Id);
            b.HasIndex(u => u.Email).IsUnique();
            b.Property(u => u.Email).HasMaxLength(256);
        });

        model.Entity<LoanApplication>(b =>
        {
            b.ToTable("Applications");
            b.HasKey(a => a.Id);
            b.HasIndex(a => a.Seq).IsUnique();
            b.HasIndex(a => a.Number).IsUnique();
            b.HasIndex(a => a.OwnerUserId);
            b.HasIndex(a => a.Status);
            b.Property(a => a.Number).HasMaxLength(32);
            b.Property(a => a.Product).HasMaxLength(64);
            // Оптимистичная блокировка: два параллельных изменения одной версии не пройдут оба.
            b.Property(a => a.Version).IsConcurrencyToken();

            b.Property(a => a.Form).HasJsonConversion();
            b.Property(a => a.Documents).HasJsonConversion();
            b.Property(a => a.Offer).HasJsonConversion();
            b.Property(a => a.Decline).HasJsonConversion();
            b.Property(a => a.DocumentRequest).HasJsonConversion();
            b.Property(a => a.Enrichment).HasJsonConversion();
            b.Property(a => a.Scoring).HasJsonConversion();
            b.Property(a => a.AiDraft).HasJsonConversion();
            b.Property(a => a.DecisionTrace).HasJsonConversion();
            b.Property(a => a.Processing).HasJsonConversion();
            b.Property(a => a.Navigator).HasJsonConversion();

            b.HasMany(a => a.History).WithOne().HasForeignKey(h => h.ApplicationId).OnDelete(DeleteBehavior.Cascade);
            b.Navigation(a => a.History).AutoInclude(false);
        });

        model.Entity<StatusHistoryEntry>(b =>
        {
            b.ToTable("StatusHistory");
            b.HasKey(h => h.Id);
            b.HasIndex(h => h.ApplicationId);
        });

        model.Entity<StoredFile>(b =>
        {
            b.ToTable("Files");
            b.HasKey(f => f.Id);
            b.HasIndex(f => f.OwnerUserId);
        });

        model.Entity<OperationRecord>(b =>
        {
            b.ToTable("Operations");
            b.HasKey(o => new { o.UserId, o.Key });
            b.Property(o => o.Key).HasMaxLength(200);
        });

        // Все enum хранятся строкой: данные читаемы в БД и не ломаются при перестановке значений.
        foreach (var entity in model.Model.GetEntityTypes())
        {
            foreach (var property in entity.GetProperties())
            {
                var type = Nullable.GetUnderlyingType(property.ClrType) ?? property.ClrType;
                if (type.IsEnum) property.SetProviderClrType(typeof(string));
            }
        }
    }
}
