using Microsoft.EntityFrameworkCore;

namespace OceanEye.Api.Data;

public static class DatabaseInitializer
{
    public static async Task InitializeAsync(IServiceProvider services, CancellationToken ct = default)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<OceanEyeDbContext>();

        if (db.Database.IsRelational())
            await db.Database.MigrateAsync(ct);
        else
            await db.Database.EnsureCreatedAsync(ct);

        var known = await db.Species.Select(s => s.ScientificName).ToListAsync(ct);
        var missing = SpeciesCatalog.All.Where(s => !known.Contains(s.ScientificName)).ToList();

        if (missing.Count > 0)
        {
            // Cópias novas: o catálogo estático não pode ficar preso ao rastreamento do EF.
            db.Species.AddRange(missing.Select(s => new Domain.Species
            {
                ScientificName = s.ScientificName,
                CommonName = s.CommonName,
                CommonNameEn = s.CommonNameEn,
                AphiaId = s.AphiaId,
                Group = s.Group,
                Status = s.Status,
                StatusAssessmentYear = s.StatusAssessmentYear,
                Description = s.Description,
                MaxLengthMeters = s.MaxLengthMeters,
                Habitat = s.Habitat
            }));
            await db.SaveChangesAsync(ct);
        }
    }
}
