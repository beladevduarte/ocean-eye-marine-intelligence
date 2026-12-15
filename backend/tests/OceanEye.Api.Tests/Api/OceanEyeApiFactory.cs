using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using OceanEye.Api.Integrations.Obis;

namespace OceanEye.Api.Tests.Api;

/// <summary>API completa com banco em memória e um OBIS falso, sem rede.</summary>
public class OceanEyeApiFactory : WebApplicationFactory<Program>
{
    public FakeObisClient Obis { get; } = new();

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) }
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("Storage:Provider", "InMemory");
        builder.UseSetting("Storage:DatabaseName", $"tests-{Guid.NewGuid()}");
        builder.UseSetting("Obis:IngestOnStartup", "false");

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<IObisClient>();
            services.AddSingleton<IObisClient>(Obis);
        });
    }
}

public class FakeObisClient : IObisClient
{
    public Dictionary<string, List<ObisOccurrence>> Records { get; } = new();
    public bool Fail { get; set; }

    public Task<ObisOccurrencePage> GetOccurrencesAsync(string scientificName, string areaWkt, int size, CancellationToken ct)
    {
        if (Fail) throw new HttpRequestException("OBIS fora do ar");

        var items = Records.GetValueOrDefault(scientificName, []).Take(size).ToList();
        return Task.FromResult(new ObisOccurrencePage(items.Count, items));
    }

    public static ObisOccurrence Record(string id, double lat, double lon, int year, string dataset = "Levantamento de teste") => new()
    {
        Id = id,
        Latitude = lat,
        Longitude = lon,
        Year = year,
        EventDate = $"{year}-06-15",
        DatasetName = dataset,
        DatasetId = dataset.GetHashCode().ToString(),
        BasisOfRecord = "HumanObservation"
    };
}
