using System.Net;
using System.Net.Http.Json;
using OceanEye.Api.Data;
using OceanEye.Api.Domain;
using OceanEye.Api.Features.Catalog;
using OceanEye.Api.Features.Ingestion;
using OceanEye.Api.Features.Insights;
using OceanEye.Api.Features.Occurrences;

namespace OceanEye.Api.Tests.Api;

public class CatalogApiTests : IClassFixture<OceanEyeApiFactory>
{
    private readonly OceanEyeApiFactory _factory;
    private readonly HttpClient _client;

    public CatalogApiTests(OceanEyeApiFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    private Task<T?> Get<T>(string url) => _client.GetFromJsonAsync<T>(url, OceanEyeApiFactory.Json);

    private async Task<SpeciesSummaryDto> SpeciesByName(string scientificName) =>
        (await Get<List<SpeciesSummaryDto>>("/api/v1/species"))!.Single(s => s.ScientificName == scientificName);

    private async Task<List<IngestionReport>> Ingest(int speciesId)
    {
        var response = await _client.PostAsJsonAsync("/api/v1/ingestion/obis",
            new ObisIngestionRequest([speciesId], null, null), OceanEyeApiFactory.Json);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<List<IngestionReport>>(OceanEyeApiFactory.Json))!;
    }

    [Fact]
    public async Task Catalog_is_seeded_with_every_tracked_species()
    {
        var species = await Get<List<SpeciesSummaryDto>>("/api/v1/species");

        Assert.Equal(SpeciesCatalog.All.Count, species!.Count);
        Assert.Contains(species, s => s.ScientificName == "Megaptera novaeangliae" && s.AphiaId == 137092);
    }

    [Fact]
    public async Task Catalog_filters_threatened_species_by_iucn_category()
    {
        var threatened = await Get<List<SpeciesSummaryDto>>("/api/v1/species?threatenedOnly=true");

        Assert.NotEmpty(threatened!);
        Assert.All(threatened!, s => Assert.True(s.IsThreatened));
        Assert.Contains(threatened!, s => s.Status == ConservationStatus.CriticallyEndangered);
        Assert.DoesNotContain(threatened!, s => s.Status == ConservationStatus.NearThreatened);
    }

    [Fact]
    public async Task Catalog_searches_common_and_scientific_names()
    {
        var byCommon = await Get<List<SpeciesSummaryDto>>("/api/v1/species?q=toninha");
        var byScientific = await Get<List<SpeciesSummaryDto>>("/api/v1/species?q=megaptera");

        Assert.Equal("Pontoporia blainvillei", Assert.Single(byCommon!).ScientificName);
        Assert.Equal("Baleia-jubarte", Assert.Single(byScientific!).CommonName);
    }

    [Fact]
    public async Task Unknown_species_returns_404()
    {
        var response = await _client.GetAsync("/api/v1/species/99999");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Ingestion_is_idempotent_and_feeds_species_statistics()
    {
        var franca = await SpeciesByName("Eubalaena australis");
        _factory.Obis.Records["Eubalaena australis"] =
        [
            FakeObisClient.Record("ea-1", -28.2, -48.6, 2015, "Monitoramento costeiro SC"),
            FakeObisClient.Record("ea-2", -28.4, -48.7, 2019, "Monitoramento costeiro SC"),
            FakeObisClient.Record("ea-3", -27.9, -48.5, 2021, "Sobrevoo aéreo"),
            new() { Id = "ea-sem-coordenada", Year = 2020 }
        ];

        var first = Assert.Single(await Ingest(franca.Id));
        var second = Assert.Single(await Ingest(franca.Id));

        Assert.Equal((3, 0, 1), (first.Inserted, first.AlreadyStored, first.Discarded));
        Assert.Equal((0, 3), (second.Inserted, second.AlreadyStored));

        var detail = await Get<SpeciesDetailDto>($"/api/v1/species/{franca.Id}");
        Assert.Equal(3, detail!.OccurrenceCount);
        Assert.Equal((2015, 2021), (detail.FirstRecordYear, detail.LastRecordYear));
        Assert.Equal("Monitoramento costeiro SC", detail.TopDatasets[0].Name);
        Assert.Equal(2, detail.TopDatasets[0].Records);
    }

    [Fact]
    public async Task Ingestion_failure_is_reported_without_breaking_the_api()
    {
        var orca = await SpeciesByName("Orcinus orca");
        _factory.Obis.Fail = true;
        try
        {
            var report = Assert.Single(await Ingest(orca.Id));
            Assert.NotNull(report.Error);
            Assert.Equal(0, report.Inserted);
        }
        finally
        {
            _factory.Obis.Fail = false;
        }
    }

    [Fact]
    public async Task Occurrences_are_filtered_by_bounding_box_and_years()
    {
        var jubarte = await SpeciesByName("Megaptera novaeangliae");
        _factory.Obis.Records["Megaptera novaeangliae"] =
        [
            FakeObisClient.Record("mn-abrolhos-1", -17.9, -38.7, 2012), // Abrolhos
            FakeObisClient.Record("mn-abrolhos-2", -18.1, -38.9, 2023),
            FakeObisClient.Record("mn-sp", -24.5, -45.1, 2023)           // litoral de SP
        ];
        await Ingest(jubarte.Id);

        var inAbrolhos = await Get<List<OccurrenceDto>>($"/api/v1/occurrences?speciesId={jubarte.Id}&bbox=-40,-19,-37,-17");
        var recentInAbrolhos = await Get<List<OccurrenceDto>>($"/api/v1/occurrences?speciesId={jubarte.Id}&bbox=-40,-19,-37,-17&fromYear=2020");

        Assert.Equal(2, inAbrolhos!.Count);
        var recent = Assert.Single(recentInAbrolhos!);
        Assert.Equal(-18.1, recent.Latitude);
        Assert.Equal(-38.9, recent.Longitude);
        Assert.Equal(OccurrenceSource.Obis, recent.Source);
        Assert.Equal(new DateOnly(2023, 6, 15), recent.EventDate);
    }

    [Theory]
    [InlineData("/api/v1/occurrences?bbox=-37,-17,-40,-19")]
    [InlineData("/api/v1/occurrences?group=kraken")]
    [InlineData("/api/v1/occurrences?source=satellite")]
    [InlineData("/api/v1/species?group=kraken")]
    [InlineData("/api/v1/insights/hotspots?cellSize=50")]
    public async Task Invalid_filters_are_validation_errors(string url)
    {
        var response = await _client.GetAsync(url);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Theory]
    [InlineData("/api/v1/occurrences?group=whale&source=obis")]
    [InlineData("/api/v1/occurrences?group=SeaTurtle")]
    [InlineData("/api/v1/species?group=seaTurtle")]
    public async Task Enum_filters_accept_the_same_casing_the_api_returns(string url)
    {
        var response = await _client.GetAsync(url);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Hotspots_and_trends_summarize_the_stored_records()
    {
        var boto = await SpeciesByName("Sotalia guianensis");
        _factory.Obis.Records["Sotalia guianensis"] =
        [
            FakeObisClient.Record("sg-1", -22.95, -43.97, 2006),
            FakeObisClient.Record("sg-2", -22.90, -43.80, 2006),
            FakeObisClient.Record("sg-3", -22.85, -43.70, 2007),
            FakeObisClient.Record("sg-4", -12.90, -38.50, 2007)
        ];
        await Ingest(boto.Id);

        var hotspots = await Get<List<Hotspot>>($"/api/v1/insights/hotspots?speciesId={boto.Id}&cellSize=1");
        var trends = await Get<List<YearCountDto>>($"/api/v1/insights/trends?speciesId={boto.Id}");

        Assert.Equal(3, hotspots![0].Records);
        Assert.Equal([new YearCountDto(2006, 2), new YearCountDto(2007, 2)], trends);
    }

    [Fact]
    public async Task Summary_counts_species_and_records()
    {
        var summary = await Get<SummaryDto>("/api/v1/insights/summary");

        Assert.Equal(SpeciesCatalog.All.Count, summary!.SpeciesTracked);
        Assert.Equal(SpeciesCatalog.All.Count(s => s.IsThreatened), summary.ThreatenedSpecies);
    }

    [Fact]
    public async Task Health_endpoint_is_up()
    {
        var response = await _client.GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}
