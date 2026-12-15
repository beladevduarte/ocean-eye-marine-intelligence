using Microsoft.EntityFrameworkCore;
using OceanEye.Api.Data;
using OceanEye.Api.Domain;
using OceanEye.Api.Integrations.Obis;

namespace OceanEye.Api.Features.Occurrences;

public record OccurrenceDto(
    Guid Id,
    int SpeciesId,
    string ScientificName,
    string CommonName,
    SpeciesGroup Group,
    ConservationStatus Status,
    double Latitude,
    double Longitude,
    DateOnly? EventDate,
    int? Year,
    double? DepthMeters,
    int? IndividualCount,
    OccurrenceSource Source,
    string? BasisOfRecord,
    string? DatasetName,
    string? Institution);

public record OccurrenceQuery(
    int? SpeciesId,
    SpeciesGroup? Group,
    string? Bbox,
    int? FromYear,
    int? ToYear,
    OccurrenceSource? Source,
    int? Limit);

public static class OccurrenceEndpoints
{
    public const int MaxLimit = 5000;

    public static RouteGroupBuilder MapOccurrenceEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/occurrences", ListAsync)
            .WithTags("Ocorrências")
            .WithSummary("Registros de ocorrência para o mapa. bbox = minLon,minLat,maxLon,maxLat");

        return api;
    }

    private static async Task<IResult> ListAsync([AsParameters] OccurrenceQuery query, OceanEyeDbContext db, CancellationToken ct)
    {
        var filtered = Filter(db.Occurrences.AsNoTracking(), query, out var error);
        if (error is not null) return Results.ValidationProblem(new Dictionary<string, string[]> { ["bbox"] = [error] });

        var limit = Math.Clamp(query.Limit ?? 2000, 1, MaxLimit);

        var items = await filtered
            .OrderByDescending(o => o.Year)
            .ThenByDescending(o => o.EventDate)
            .Take(limit)
            .Select(o => new OccurrenceDto(
                o.Id, o.SpeciesId, o.Species!.ScientificName, o.Species.CommonName, o.Species.Group, o.Species.Status,
                o.Location.Y, o.Location.X, o.EventDate, o.Year, o.DepthMeters, o.IndividualCount,
                o.Source, o.BasisOfRecord, o.DatasetName, o.Institution))
            .ToListAsync(ct);

        return Results.Ok(items);
    }

    /// <summary>Filtros compartilhados entre o mapa e os indicadores.</summary>
    public static IQueryable<Occurrence> Filter(IQueryable<Occurrence> source, OccurrenceQuery query, out string? error)
    {
        error = null;
        var q = source;

        if (query.SpeciesId is { } speciesId) q = q.Where(o => o.SpeciesId == speciesId);
        if (query.Group is { } group) q = q.Where(o => o.Species!.Group == group);
        if (query.Source is { } origin) q = q.Where(o => o.Source == origin);
        if (query.FromYear is { } from) q = q.Where(o => o.Year >= from);
        if (query.ToYear is { } to) q = q.Where(o => o.Year <= to);

        if (!string.IsNullOrWhiteSpace(query.Bbox))
        {
            if (!BoundingBox.TryParse(query.Bbox, out var box))
            {
                error = "Use o formato minLon,minLat,maxLon,maxLat com valores em graus.";
                return q;
            }

            var envelope = ObisMapper.Geometry.ToGeometry(box.ToEnvelope());
            q = q.Where(o => o.Location.Intersects(envelope));
        }

        return q;
    }
}
