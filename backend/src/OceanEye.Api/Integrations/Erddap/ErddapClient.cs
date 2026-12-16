using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace OceanEye.Api.Integrations.Erddap;

public record SstReading(DateOnly Date, double TemperatureC);

public record SstSeries(
    IReadOnlyList<SstReading> Readings,
    double GridLatitude,
    double GridLongitude,
    DateTimeOffset FetchedAt,
    bool Stale);

public interface ISeaTemperatureSource
{
    /// <summary>Últimos dias de temperatura da superfície do mar no ponto da grade mais próximo. Nulo se a NOAA nunca respondeu.</summary>
    Task<SstSeries?> GetRecentAsync(double latitude, double longitude, int days, CancellationToken ct);
}

/// <summary>
/// NOAA Coral Reef Watch CoralTemp (noaacrwsstDaily) via ERDDAP. A resposta fica em cache por 6 horas
/// (o produto é diário); se a NOAA cair, a última série boa continua sendo servida marcada como desatualizada.
/// </summary>
public class ErddapClient(HttpClient http, IMemoryCache cache, ILogger<ErddapClient> logger) : ISeaTemperatureSource
{
    private static readonly TimeSpan Fresh = TimeSpan.FromHours(6);

    public async Task<SstSeries?> GetRecentAsync(double latitude, double longitude, int days, CancellationToken ct)
    {
        days = Math.Clamp(days, 1, 90);
        var key = $"sst:{latitude:F2}:{longitude:F2}:{days}";

        if (cache.TryGetValue(key, out SstSeries? cached) && cached is not null && DateTimeOffset.UtcNow - cached.FetchedAt < Fresh)
            return cached;

        try
        {
            var lat = latitude.ToString("F3", CultureInfo.InvariantCulture);
            var lon = longitude.ToString("F3", CultureInfo.InvariantCulture);
            // Índice "last-N:1:last" pega os N+1 dias mais recentes; coordenadas entre parênteses usam o ponto mais próximo.
            var query = $"griddap/noaacrwsstDaily.json?analysed_sst%5Blast-{days - 1}:1:last%5D%5B({lat})%5D%5B({lon})%5D";

            using var response = await http.GetAsync(query, ct);
            response.EnsureSuccessStatusCode();
            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            var series = Parse(await JsonDocument.ParseAsync(stream, cancellationToken: ct));

            cache.Set(key, series, TimeSpan.FromDays(7));
            return series;
        }
        // Qualquer falha da NOAA (rede, JSON, ou o tempo limite e o disjuntor do Polly, que têm tipos próprios)
        // vira "sem leitura": uma estação lenta não pode derrubar a tela inteira. Só o cancelamento de quem chamou passa.
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "NOAA ERDDAP indisponível para {Lat},{Lon}", latitude, longitude);
            return cached is null ? null : cached with { Stale = true };
        }
    }

    internal static SstSeries Parse(JsonDocument doc)
    {
        var rows = doc.RootElement.GetProperty("table").GetProperty("rows");
        var readings = new List<SstReading>();
        double gridLat = 0, gridLon = 0;

        foreach (var row in rows.EnumerateArray())
        {
            gridLat = row[1].GetDouble();
            gridLon = row[2].GetDouble();
            // Pixels de terra ou nuvem vêm como null ou NaN.
            if (row[3].ValueKind != JsonValueKind.Number) continue;
            var value = row[3].GetDouble();
            if (double.IsNaN(value) || value is < -3 or > 40) continue;

            var date = DateOnly.FromDateTime(DateTime.Parse(row[0].GetString()!, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal));
            readings.Add(new SstReading(date, Math.Round(value, 2)));
        }

        return new SstSeries(readings, gridLat, gridLon, DateTimeOffset.UtcNow, Stale: false);
    }
}
