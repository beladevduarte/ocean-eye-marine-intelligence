using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using OceanEye.Api.Features.Acoustics;
using OceanEye.Api.Integrations.Erddap;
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
        builder.UseSetting("Demo:SeedExpeditions", SeedDemo ? "true" : "false");
        if (ApiKey is not null) builder.UseSetting("Security:ApiKey", ApiKey);

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<IObisClient>();
            services.AddSingleton<IObisClient>(Obis);
            services.RemoveAll<ISeaTemperatureSource>();
            services.AddSingleton<ISeaTemperatureSource>(Sst);
            services.RemoveAll<IAcousticAnalyzer>();
            services.AddSingleton<IAcousticAnalyzer>(Acoustics);
        });
    }

    public FakeSeaTemperature Sst { get; } = new();
    public FakeAcousticAnalyzer Acoustics { get; } = new();
    protected virtual bool SeedDemo => false;
    protected virtual string? ApiKey => null;
}

public class DemoApiFactory : OceanEyeApiFactory
{
    protected override bool SeedDemo => true;
}

public class SecuredApiFactory : OceanEyeApiFactory
{
    public const string Key = "chave-de-teste";
    protected override string? ApiKey => Key;
}

public class FakeSeaTemperature : ISeaTemperatureSource
{
    public double Temperature { get; set; } = 26.5;
    public bool Down { get; set; }

    public Task<SstSeries?> GetRecentAsync(double latitude, double longitude, int days, CancellationToken ct)
    {
        if (Down) return Task.FromResult<SstSeries?>(null);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var readings = Enumerable.Range(0, days)
            .Select(i => new SstReading(today.AddDays(i - days), Temperature - (days - i) * 0.01))
            .ToList();
        return Task.FromResult<SstSeries?>(new SstSeries(readings, latitude, longitude, DateTimeOffset.UtcNow, false));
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

public class FakeAcousticAnalyzer : IAcousticAnalyzer
{
    public AcousticResponse? Next { get; set; } = new(System.Net.HttpStatusCode.OK, """{"detections":[],"experimental":true}""");
    public string? ReceivedName { get; private set; }
    public long ReceivedBytes { get; private set; }

    public async Task<AcousticResponse?> AnalyzeAsync(Stream audio, string fileName, CancellationToken ct)
    {
        using var copy = new MemoryStream();
        await audio.CopyToAsync(copy, ct);
        ReceivedName = fileName;
        ReceivedBytes = copy.Length;
        return Next;
    }
}
