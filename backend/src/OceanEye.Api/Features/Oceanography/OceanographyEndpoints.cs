using OceanEye.Api.Integrations.Erddap;

namespace OceanEye.Api.Features.Oceanography;

public record MeasuredValue(double Value, string Unit, string Origin, string Source, DateOnly Date, bool Stale);

public record SimulatedValue(SimulatedMetric Metric, string Label, double Value, string Unit, string Origin);

public record StationSnapshotDto(
    string Id,
    string Name,
    string Region,
    double Latitude,
    double Longitude,
    string Description,
    MeasuredValue? SeaSurfaceTemperature,
    IReadOnlyList<SimulatedValue> Telemetry);

public record SstSeriesDto(string StationId, string Source, string Origin, double GridLatitude, double GridLongitude, bool Stale, IReadOnlyList<SstReading> Readings);

public record TelemetrySeriesDto(string StationId, SimulatedMetric Metric, string Label, string Unit, string Origin, IReadOnlyList<TelemetryPoint> Points);

public static class OceanographyEndpoints
{
    public const string NoaaSource = "NOAA Coral Reef Watch CoralTemp (ERDDAP)";

    /// <summary>Mesma janela em todas as consultas, para todas usarem a mesma entrada do cache.</summary>
    public const int SeriesDays = 30;

    public static RouteGroupBuilder MapOceanographyEndpoints(this RouteGroupBuilder api)
    {
        var group = api.MapGroup("/oceanography").WithTags("Oceanografia");

        group.MapGet("/stations", ListAsync)
            .WithSummary("Estações com a temperatura real mais recente (NOAA) e a telemetria simulada atual");

        group.MapGet("/stations/{id}/sst", SstAsync)
            .WithSummary("Temperatura da superfície do mar nos últimos dias (dado real da NOAA)");

        group.MapGet("/stations/{id}/telemetry", Telemetry)
            .WithSummary("Série horária simulada de salinidade, oxigênio ou turbidez");

        return api;
    }

    private static async Task<IResult> ListAsync(ISeaTemperatureSource sst, TimeProvider clock, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var tasks = Stations.All.Select(async s =>
        {
            var series = await sst.GetRecentAsync(s.Latitude, s.Longitude, SeriesDays, ct);
            return Snapshot(s, series, now);
        });

        return Results.Ok(await Task.WhenAll(tasks));
    }

    private static async Task<IResult> SstAsync(string id, int? days, ISeaTemperatureSource sst, CancellationToken ct)
    {
        var station = Stations.Find(id);
        if (station is null) return Results.NotFound();

        var series = await sst.GetRecentAsync(station.Latitude, station.Longitude, days ?? SeriesDays, ct);
        if (series is null)
            return Results.Problem("A NOAA não respondeu e ainda não há leitura guardada para esta estação.", statusCode: 503);

        return Results.Ok(new SstSeriesDto(station.Id, NoaaSource, "measured", series.GridLatitude, series.GridLongitude, series.Stale, series.Readings));
    }

    private static IResult Telemetry(string id, string? metric, int? hours, TimeProvider clock)
    {
        var station = Stations.Find(id);
        if (station is null) return Results.NotFound();

        if (!Enum.TryParse<SimulatedMetric>(metric ?? nameof(SimulatedMetric.Salinity), ignoreCase: true, out var parsed))
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["metric"] = ["Use salinity, dissolvedOxygen ou turbidity."]
            });

        var info = TelemetrySimulator.Metrics.Single(m => m.Metric == parsed);
        var points = TelemetrySimulator.Series(station, parsed, clock.GetUtcNow(), Math.Clamp(hours ?? 48, 1, 24 * 14));
        return Results.Ok(new TelemetrySeriesDto(station.Id, parsed, info.Label, info.Unit, "simulated", points));
    }

    internal static StationSnapshotDto Snapshot(Station s, SstSeries? series, DateTimeOffset now)
    {
        var latest = series?.Readings.LastOrDefault();
        var measured = latest is null
            ? null
            : new MeasuredValue(latest.TemperatureC, "°C", "measured", NoaaSource, latest.Date, series!.Stale);

        var telemetry = TelemetrySimulator.Metrics
            .Select(m => new SimulatedValue(m.Metric, m.Label, TelemetrySimulator.ValueAt(s, m.Metric, now), m.Unit, "simulated"))
            .ToList();

        return new StationSnapshotDto(s.Id, s.Name, s.Region, s.Latitude, s.Longitude, s.Description, measured, telemetry);
    }
}
