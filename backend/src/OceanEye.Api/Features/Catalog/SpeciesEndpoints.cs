using Microsoft.EntityFrameworkCore;
using OceanEye.Api.Data;
using OceanEye.Api.Domain;

namespace OceanEye.Api.Features.Catalog;

public record SpeciesSummaryDto(
    int Id,
    string ScientificName,
    string CommonName,
    string CommonNameEn,
    int AphiaId,
    SpeciesGroup Group,
    ConservationStatus Status,
    int StatusAssessmentYear,
    bool IsThreatened,
    int OccurrenceCount,
    int? LastRecordYear);

public record DatasetShareDto(string Name, int Records);

public record SpeciesDetailDto(
    int Id,
    string ScientificName,
    string CommonName,
    string CommonNameEn,
    int AphiaId,
    SpeciesGroup Group,
    ConservationStatus Status,
    int StatusAssessmentYear,
    bool IsThreatened,
    string Description,
    string? Habitat,
    double? MaxLengthMeters,
    int OccurrenceCount,
    int? FirstRecordYear,
    int? LastRecordYear,
    double? MinDepthMeters,
    double? MaxDepthMeters,
    IReadOnlyList<DatasetShareDto> TopDatasets,
    string WormsUrl,
    string ObisUrl);

public static class SpeciesEndpoints
{
    public static RouteGroupBuilder MapSpeciesEndpoints(this RouteGroupBuilder api)
    {
        var group = api.MapGroup("/species").WithTags("Espécies");

        group.MapGet("/", ListAsync)
            .WithSummary("Catálogo de espécies acompanhadas, com contagem de registros");

        group.MapGet("/{id:int}", GetAsync)
            .WithSummary("Ficha completa da espécie, com estatísticas dos registros");

        return api;
    }

    private static async Task<IResult> ListAsync(
        OceanEyeDbContext db,
        string? group,
        string? q,
        bool? threatenedOnly,
        CancellationToken ct)
    {
        var query = db.Species.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(group))
        {
            if (!Enum.TryParse<SpeciesGroup>(group, ignoreCase: true, out var parsed))
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["group"] = [$"Grupos aceitos: {string.Join(", ", Enum.GetNames<SpeciesGroup>())}."]
                });
            query = query.Where(s => s.Group == parsed);
        }
        if (threatenedOnly == true) query = query.Where(s => ConservationStatuses.Threatened.Contains(s.Status));
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLower();
            query = query.Where(s => s.CommonName.ToLower().Contains(term)
                                     || s.ScientificName.ToLower().Contains(term)
                                     || s.CommonNameEn.ToLower().Contains(term));
        }

        var items = await query
            .OrderBy(s => s.CommonName)
            .Select(s => new SpeciesSummaryDto(
                s.Id, s.ScientificName, s.CommonName, s.CommonNameEn, s.AphiaId, s.Group, s.Status,
                s.StatusAssessmentYear, ConservationStatuses.Threatened.Contains(s.Status),
                s.Occurrences.Count,
                s.Occurrences.Max(o => o.Year)))
            .ToListAsync(ct);

        return Results.Ok(items);
    }

    private static async Task<IResult> GetAsync(int id, OceanEyeDbContext db, CancellationToken ct)
    {
        var species = await db.Species.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id, ct);
        if (species is null) return Results.NotFound();

        var occurrences = db.Occurrences.AsNoTracking().Where(o => o.SpeciesId == id);

        var stats = await occurrences
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Count = g.Count(),
                FirstYear = g.Min(o => o.Year),
                LastYear = g.Max(o => o.Year),
                MinDepth = g.Min(o => o.DepthMeters),
                MaxDepth = g.Max(o => o.DepthMeters)
            })
            .FirstOrDefaultAsync(ct);

        var topDatasets = await occurrences
            .Where(o => o.DatasetName != null)
            .GroupBy(o => o.DatasetName!)
            .OrderByDescending(g => g.Count())
            .Take(5)
            .Select(g => new DatasetShareDto(g.Key, g.Count()))
            .ToListAsync(ct);

        return Results.Ok(new SpeciesDetailDto(
            species.Id, species.ScientificName, species.CommonName, species.CommonNameEn, species.AphiaId,
            species.Group, species.Status, species.StatusAssessmentYear, species.IsThreatened,
            species.Description, species.Habitat, species.MaxLengthMeters,
            stats?.Count ?? 0, stats?.FirstYear, stats?.LastYear, stats?.MinDepth, stats?.MaxDepth,
            topDatasets,
            $"https://www.marinespecies.org/aphia.php?p=taxdetails&id={species.AphiaId}",
            $"https://obis.org/taxon/{species.AphiaId}"));
    }
}
