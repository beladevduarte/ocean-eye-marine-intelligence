using Microsoft.EntityFrameworkCore;
using OceanEye.Api.Data;
using OceanEye.Api.Domain;
using OceanEye.Api.Features.Ingestion;
using OceanEye.Api.Features.Occurrences;

namespace OceanEye.Api.Features.Insights;

public record GroupCountDto(SpeciesGroup Group, int Species, int Records);

public record SummaryDto(
    int SpeciesTracked,
    int ThreatenedSpecies,
    int Occurrences,
    int Datasets,
    int? FirstRecordYear,
    int? LastRecordYear,
    IReadOnlyList<GroupCountDto> ByGroup,
    DateTimeOffset? LastIngestionAt);

public record YearCountDto(int Year, int Records);

public static class InsightEndpoints
{
    public static RouteGroupBuilder MapInsightEndpoints(this RouteGroupBuilder api)
    {
        var group = api.MapGroup("/insights").WithTags("Inteligência");

        group.MapGet("/summary", SummaryAsync).WithSummary("Números gerais para o painel");
        group.MapGet("/hotspots", HotspotsAsync).WithSummary("Células da grade com maior concentração de registros");
        group.MapGet("/trends", TrendsAsync).WithSummary("Registros por ano");

        return api;
    }

    private static async Task<IResult> SummaryAsync(OceanEyeDbContext db, IngestionLog log, CancellationToken ct)
    {
        var byGroup = await db.Species.AsNoTracking()
            .GroupBy(s => s.Group)
            .Select(g => new GroupCountDto(g.Key, g.Count(), g.Sum(s => s.Occurrences.Count)))
            .ToListAsync(ct);

        var occurrences = db.Occurrences.AsNoTracking();

        return Results.Ok(new SummaryDto(
            await db.Species.CountAsync(ct),
            await db.Species.CountAsync(s => ConservationStatuses.Threatened.Contains(s.Status), ct),
            await occurrences.CountAsync(ct),
            await occurrences.Where(o => o.DatasetId != null).Select(o => o.DatasetId).Distinct().CountAsync(ct),
            await occurrences.MinAsync(o => o.Year, ct),
            await occurrences.MaxAsync(o => o.Year, ct),
            byGroup.OrderByDescending(g => g.Records).ToList(),
            log.Recent().FirstOrDefault()?.FinishedAt));
    }

    private static async Task<IResult> HotspotsAsync(
        [AsParameters] OccurrenceQuery query,
        double? cellSize,
        int? top,
        OceanEyeDbContext db,
        CancellationToken ct)
    {
        var size = cellSize ?? 1.0;
        if (size is < 0.1 or > 10)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["cellSize"] = ["Use um valor entre 0.1 e 10 graus."] });

        var filtered = OccurrenceEndpoints.Filter(db.Occurrences.AsNoTracking(), query, out var error);
        if (error is not null) return Results.ValidationProblem(new Dictionary<string, string[]> { ["bbox"] = [error] });

        var points = await filtered
            .Select(o => new GeoPoint(o.Location.X, o.Location.Y, o.SpeciesId))
            .ToListAsync(ct);

        return Results.Ok(HotspotCalculator.Compute(points, size, Math.Clamp(top ?? 25, 1, 200)));
    }

    private static async Task<IResult> TrendsAsync([AsParameters] OccurrenceQuery query, OceanEyeDbContext db, CancellationToken ct)
    {
        var filtered = OccurrenceEndpoints.Filter(db.Occurrences.AsNoTracking(), query, out var error);
        if (error is not null) return Results.ValidationProblem(new Dictionary<string, string[]> { ["bbox"] = [error] });

        var years = await filtered
            .Where(o => o.Year != null)
            .GroupBy(o => o.Year!.Value)
            .OrderBy(g => g.Key)
            .Select(g => new YearCountDto(g.Key, g.Count()))
            .ToListAsync(ct);

        return Results.Ok(years);
    }
}
