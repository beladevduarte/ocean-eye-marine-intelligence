using System.Globalization;
using System.Text.Json;
using NetTopologySuite.Geometries;
using OceanEye.Api.Domain;

namespace OceanEye.Api.Integrations.Obis;

/// <summary>Converte registros do OBIS no modelo do Ocean Eye, descartando os que não podem ir para o mapa.</summary>
public static class ObisMapper
{
    public static readonly GeometryFactory Geometry = new(new PrecisionModel(), 4326);

    public static Occurrence? ToOccurrence(ObisOccurrence source, int speciesId)
    {
        if (string.IsNullOrWhiteSpace(source.Id)) return null;
        if (source.Latitude is not { } lat || source.Longitude is not { } lon) return null;
        if (lat is < -90 or > 90 || lon is < -180 or > 180) return null;

        var eventDate = ParseEventDate(source.EventDate);

        return new Occurrence
        {
            SpeciesId = speciesId,
            Source = OccurrenceSource.Obis,
            ExternalId = source.Id,
            Location = Geometry.CreatePoint(new Coordinate(lon, lat)),
            EventDate = eventDate,
            Year = source.Year ?? eventDate?.Year,
            DepthMeters = ResolveDepth(source),
            IndividualCount = ParseCount(source.IndividualCount),
            BasisOfRecord = source.BasisOfRecord,
            DatasetName = source.DatasetName,
            DatasetId = source.DatasetId,
            Institution = source.InstitutionCode
        };
    }

    /// <summary>
    /// O campo eventDate do Darwin Core aceita data completa, só ano-mês, intervalos ("2007-03/2007-04")
    /// e data com hora. Só aceitamos quando o dia é conhecido; nos outros casos fica apenas o ano.
    /// </summary>
    internal static DateOnly? ParseEventDate(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw) || raw.Length < 10) return null;

        var datePart = raw[..10];
        if (raw.Length > 10 && raw[10] is not ('T' or ' ' or '/')) return null;

        return DateOnly.TryParseExact(datePart, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date
            : null;
    }

    internal static double? ResolveDepth(ObisOccurrence source)
    {
        var depth = source.Depth ?? (source.MinimumDepth, source.MaximumDepth) switch
        {
            ({ } min, { } max) => (min + max) / 2,
            ({ } min, null) => min,
            (null, { } max) => max,
            _ => (double?)null
        };

        return depth is >= 0 and < 11_000 ? depth : null;
    }

    internal static int? ParseCount(JsonElement? element)
    {
        if (element is not { } value) return null;

        return value.ValueKind switch
        {
            JsonValueKind.Number when value.TryGetDouble(out var n) && n is >= 0 and < 1_000_000 => (int)n,
            JsonValueKind.String when double.TryParse(value.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var n)
                                      && n is >= 0 and < 1_000_000 => (int)n,
            _ => null
        };
    }
}
