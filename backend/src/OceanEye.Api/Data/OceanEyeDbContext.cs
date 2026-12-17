using Microsoft.EntityFrameworkCore;
using OceanEye.Api.Domain;

namespace OceanEye.Api.Data;

public class OceanEyeDbContext(DbContextOptions<OceanEyeDbContext> options) : DbContext(options)
{
    public DbSet<Species> Species => Set<Species>();
    public DbSet<Occurrence> Occurrences => Set<Occurrence>();
    public DbSet<Expedition> Expeditions => Set<Expedition>();
    public DbSet<Observation> Observations => Set<Observation>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Expedition>(e =>
        {
            e.ToTable("expeditions");
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.Vessel).HasMaxLength(120);
            e.Property(x => x.Objective).HasMaxLength(1000);
            e.Property(x => x.Region).HasMaxLength(200);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.HasMany(x => x.Observations).WithOne(o => o.Expedition).HasForeignKey(o => o.ExpeditionId);
        });

        modelBuilder.Entity<Observation>(e =>
        {
            e.ToTable("observations");
            e.Property(o => o.Location).HasColumnType("geometry(Point, 4326)");
            e.HasIndex(o => o.Location).HasMethod("gist");
            e.Property(o => o.Behavior).HasMaxLength(200);
            e.Property(o => o.Notes).HasMaxLength(2000);
            e.Property(o => o.Observer).HasMaxLength(60);
            e.Property(o => o.Equipment).HasMaxLength(120);
            e.HasIndex(o => o.ClientId).IsUnique();
            e.HasOne(o => o.Species).WithMany().HasForeignKey(o => o.SpeciesId);
        });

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
