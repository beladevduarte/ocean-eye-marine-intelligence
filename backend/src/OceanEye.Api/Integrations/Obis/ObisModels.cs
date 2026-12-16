using System.Text.Json;
using System.Text.Json.Serialization;

namespace OceanEye.Api.Integrations.Obis;

public class ObisOptions
{
    public const string Section = "Obis";

    public string BaseUrl { get; set; } = "https://api.obis.org/v3/";

    /// <summary>Área padrão de ingestão em WKT (costa brasileira).</summary>
    public string DefaultArea { get; set; } = "POLYGON((-55 -35, -25 -35, -25 6, -55 6, -55 -35))";

    public int RecordsPerSpecies { get; set; } = 500;
    public bool IngestOnStartup { get; set; } = true;
}

public record ObisOccurrencePage(
    [property: JsonPropertyName("total")] int Total,
    [property: JsonPropertyName("results")] List<ObisOccurrence> Results);

/// <summary>Campos do OBIS que o Ocean Eye usa. Os nomes seguem o padrão Darwin Core.</summary>
public record ObisOccurrence
{
    [JsonPropertyName("id")] public string? Id { get; init; }
    [JsonPropertyName("scientificName")] public string? ScientificName { get; init; }
    [JsonPropertyName("aphiaID")] public int? AphiaId { get; init; }
    [JsonPropertyName("decimalLatitude")] public double? Latitude { get; init; }
    [JsonPropertyName("decimalLongitude")] public double? Longitude { get; init; }
    [JsonPropertyName("eventDate")] public string? EventDate { get; init; }
    [JsonPropertyName("date_year")] public int? Year { get; init; }
    [JsonPropertyName("depth")] public double? Depth { get; init; }
    [JsonPropertyName("minimumDepthInMeters")] public double? MinimumDepth { get; init; }
    [JsonPropertyName("maximumDepthInMeters")] public double? MaximumDepth { get; init; }
    [JsonPropertyName("individualCount")] public JsonElement? IndividualCount { get; init; }
    [JsonPropertyName("basisOfRecord")] public string? BasisOfRecord { get; init; }
    [JsonPropertyName("datasetName")] public string? DatasetName { get; init; }
    [JsonPropertyName("dataset_id")] public string? DatasetId { get; init; }
    [JsonPropertyName("institutionCode")] public string? InstitutionCode { get; init; }
}
