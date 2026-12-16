using Microsoft.EntityFrameworkCore;
using OceanEye.Api.Data;
using OceanEye.Api.Domain;
using OceanEye.Api.Features.Oceanography;
using OceanEye.Api.Integrations.Erddap;

namespace OceanEye.Api.Features.Alerts;

public static class AlertEndpoints
{
    public static RouteGroupBuilder MapAlertEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/alerts", ListAsync)
            .WithTags("Inteligência")
            .WithSummary("Alertas de temperatura, qualidade da água e avistamentos de espécies ameaçadas");
        return api;
    }

    private static async Task<IResult> ListAsync(OceanEyeDbContext db, ISeaTemperatureSource sst, TimeProvider clock, CancellationToken ct)
    {
        var now = clock.GetUtcNow();

        var stations = await Task.WhenAll(Stations.All.Select(async s =>
            OceanographyEndpoints.Snapshot(s, await sst.GetRecentAsync(s.Latitude, s.Longitude, OceanographyEndpoints.SeriesDays, ct), now)));

        var since = now.AddDays(-30);
        var sightings = await db.Observations.AsNoTracking()
            .Where(o => o.ObservedAt >= since && ConservationStatuses.Threatened.Contains(o.Species!.Status))
            .Select(o => new ThreatenedSighting(o.ExpeditionId, o.Expedition!.Name, o.Species!.CommonName, o.Species.Status,
                o.Individuals, o.ObservedAt, o.Expedition.IsDemo))
            .ToListAsync(ct);

        return Results.Ok(AlertEngine.Evaluate(stations, sightings, now));
    }
}
