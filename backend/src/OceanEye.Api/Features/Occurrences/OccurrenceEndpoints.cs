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
    string? Group,
    string? Bbox,
    int? FromYear,
    int? ToYear,
    string? Source,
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
        var filtered = Filter(db.Occurrences.AsNoTracking(), query, out var errors);
        if (errors is not null) return Results.ValidationProblem(errors);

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

    /// <summary>Filtros compartilhados entre o mapa e os indicadores. Erros de parâmetro voltam em <paramref name="errors"/>.</summary>
    public static IQueryable<Occurrence> Filter(
        IQueryable<Occurrence> source,
        OccurrenceQuery query,
        out Dictionary<string, string[]>? errors)
    {
        errors = null;
        var q = source;

        if (query.SpeciesId is { } speciesId) q = q.Where(o => o.SpeciesId == speciesId);
        if (query.FromYear is { } from) q = q.Where(o => o.Year >= from);
        if (query.ToYear is { } to) q = q.Where(o => o.Year <= to);

        if (!string.IsNullOrWhiteSpace(query.Group))
        {
            if (Enum.TryParse<SpeciesGroup>(query.Group, ignoreCase: true, out var group))
                q = q.Where(o => o.Species!.Group == group);
            else
                (errors ??= [])["group"] = [$"Grupos aceitos: {string.Join(", ", Enum.GetNames<SpeciesGroup>())}."];
        }

        if (!string.IsNullOrWhiteSpace(query.Source))
        {
            if (Enum.TryParse<OccurrenceSource>(query.Source, ignoreCase: true, out var origin))
                q = q.Where(o => o.Source == origin);
            else
                (errors ??= [])["source"] = ["Use obis ou expedition."];
        }

        if (!string.IsNullOrWhiteSpace(query.Bbox))
        {
            if (BoundingBox.TryParse(query.Bbox, out var box))
            {
                var envelope = ObisMapper.Geometry.ToGeometry(box.ToEnvelope());
                q = q.Where(o => o.Location.Intersects(envelope));
            }
            else
            {
                (errors ??= [])["bbox"] = ["Use o formato minLon,minLat,maxLon,maxLat com valores em graus."];
            }
        }

        return q;
    }
}
