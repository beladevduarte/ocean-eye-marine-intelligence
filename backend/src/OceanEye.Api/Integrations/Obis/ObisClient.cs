using System.Text.Json;
using System.Text.Json.Serialization;

namespace OceanEye.Api.Integrations.Obis;

public interface IObisClient
{
    Task<ObisOccurrencePage> GetOccurrencesAsync(string scientificName, string areaWkt, int size, CancellationToken ct);
}

public class ObisClient(HttpClient http) : IObisClient
{
    private const string Fields =
        "id,scientificName,aphiaID,decimalLatitude,decimalLongitude,eventDate,date_year,depth," +
        "minimumDepthInMeters,maximumDepthInMeters,individualCount,basisOfRecord,datasetName,dataset_id,institutionCode";

    internal static readonly JsonSerializerOptions JsonOptions = new()
    {
        NumberHandling = JsonNumberHandling.AllowReadingFromString
    };

    public async Task<ObisOccurrencePage> GetOccurrencesAsync(string scientificName, string areaWkt, int size, CancellationToken ct)
    {
        var query = $"occurrence?scientificname={Uri.EscapeDataString(scientificName)}" +
                    $"&geometry={Uri.EscapeDataString(areaWkt)}" +
                    $"&size={Math.Clamp(size, 1, 5000)}" +
                    $"&fields={Fields}";

        using var response = await http.GetAsync(query, ct);
        response.EnsureSuccessStatusCode();

        await using var stream = await response.Content.ReadAsStreamAsync(ct);
        var page = await JsonSerializer.DeserializeAsync<ObisOccurrencePage>(stream, JsonOptions, ct);
        return page ?? new ObisOccurrencePage(0, []);
    }
}
