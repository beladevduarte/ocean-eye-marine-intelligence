using System.Globalization;
using NetTopologySuite.Geometries;

namespace OceanEye.Api.Features.Occurrences;

public readonly record struct BoundingBox(double MinLon, double MinLat, double MaxLon, double MaxLat)
{
    public static bool TryParse(string? raw, out BoundingBox box)
    {
        box = default;
        var parts = raw?.Split(',', StringSplitOptions.TrimEntries);
        if (parts is not { Length: 4 }) return false;

        var values = new double[4];
        for (var i = 0; i < 4; i++)
        {
            if (!double.TryParse(parts[i], NumberStyles.Float, CultureInfo.InvariantCulture, out values[i])) return false;
        }

        var candidate = new BoundingBox(values[0], values[1], values[2], values[3]);
        if (!candidate.IsValid) return false;

        box = candidate;
        return true;
    }

    public bool IsValid =>
        MinLon is >= -180 and <= 180 && MaxLon is >= -180 and <= 180 &&
        MinLat is >= -90 and <= 90 && MaxLat is >= -90 and <= 90 &&
        MinLon < MaxLon && MinLat < MaxLat;

    public Envelope ToEnvelope() => new(MinLon, MaxLon, MinLat, MaxLat);
}
