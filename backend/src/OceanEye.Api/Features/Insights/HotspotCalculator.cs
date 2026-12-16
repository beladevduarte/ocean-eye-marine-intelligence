namespace OceanEye.Api.Features.Insights;

public readonly record struct GeoPoint(double Longitude, double Latitude, int SpeciesId);

public record Hotspot(
    double MinLon,
    double MinLat,
    double MaxLon,
    double MaxLat,
    double CenterLon,
    double CenterLat,
    int Records,
    int DistinctSpecies,
    double Intensity);

/// <summary>
/// Agrupa registros numa grade regular de latitude/longitude e devolve as células com mais registros.
/// Intensidade vai de 0 a 1 em relação à célula mais densa, para o mapa de calor.
/// </summary>
public static class HotspotCalculator
{
    public static IReadOnlyList<Hotspot> Compute(IEnumerable<GeoPoint> points, double cellSizeDegrees, int top)
    {
        if (cellSizeDegrees <= 0) throw new ArgumentOutOfRangeException(nameof(cellSizeDegrees));

        var cells = points
            .GroupBy(p => (
                X: (int)Math.Floor(p.Longitude / cellSizeDegrees),
                Y: (int)Math.Floor(p.Latitude / cellSizeDegrees)))
            .Select(g => new
            {
                g.Key.X,
                g.Key.Y,
                Records = g.Count(),
                Species = g.Select(p => p.SpeciesId).Distinct().Count()
            })
            .OrderByDescending(c => c.Records)
            .ThenByDescending(c => c.Species)
            .Take(top)
            .ToList();

        if (cells.Count == 0) return [];

        double max = cells[0].Records;

        return cells.Select(c =>
        {
            var minLon = Math.Round(c.X * cellSizeDegrees, 6);
            var minLat = Math.Round(c.Y * cellSizeDegrees, 6);
            var maxLon = Math.Round(minLon + cellSizeDegrees, 6);
            var maxLat = Math.Round(minLat + cellSizeDegrees, 6);
            return new Hotspot(minLon, minLat, maxLon, maxLat,
                (minLon + maxLon) / 2, (minLat + maxLat) / 2,
                c.Records, c.Species, Math.Round(c.Records / max, 3));
        }).ToList();
    }
}
