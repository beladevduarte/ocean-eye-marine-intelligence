using Microsoft.EntityFrameworkCore;
using OceanEye.Api.Domain;

namespace OceanEye.Api.Data;

public class OceanEyeDbContext(DbContextOptions<OceanEyeDbContext> options) : DbContext(options)
{
    public DbSet<Species> Species => Set<Species>();
    public DbSet<Occurrence> Occurrences => Set<Occurrence>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasPostgresExtension("postgis");

        modelBuilder.Entity<Species>(e =>
        {
            e.ToTable("species");
            e.HasIndex(s => s.ScientificName).IsUnique();
            e.Property(s => s.ScientificName).HasMaxLength(200);
            e.Property(s => s.CommonName).HasMaxLength(120);
            e.Property(s => s.CommonNameEn).HasMaxLength(120);
            e.Property(s => s.Description).HasMaxLength(2000);
            e.Property(s => s.Habitat).HasMaxLength(300);
            e.Property(s => s.Group).HasConversion<string>().HasMaxLength(30);
            e.Property(s => s.Status).HasConversion<string>().HasMaxLength(30);
            e.Ignore(s => s.IsThreatened);
        });

        modelBuilder.Entity<Occurrence>(e =>
        {
            e.ToTable("occurrences");
            e.Property(o => o.Location).HasColumnType("geometry(Point, 4326)");
            e.HasIndex(o => o.Location).HasMethod("gist");
            e.HasIndex(o => new { o.Source, o.ExternalId }).IsUnique();
            e.HasIndex(o => new { o.SpeciesId, o.Year });
            e.Property(o => o.Source).HasConversion<string>().HasMaxLength(20);
            e.Property(o => o.ExternalId).HasMaxLength(100);
            e.Property(o => o.BasisOfRecord).HasMaxLength(60);
            e.Property(o => o.DatasetName).HasMaxLength(500);
            e.Property(o => o.DatasetId).HasMaxLength(100);
            e.Property(o => o.Institution).HasMaxLength(200);
            e.HasOne(o => o.Species).WithMany(s => s.Occurrences).HasForeignKey(o => o.SpeciesId);
        });
    }
}
