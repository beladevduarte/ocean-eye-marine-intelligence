using System.Net;
using System.Text;
using OceanEye.Api.Integrations.Obis;

namespace OceanEye.Api.Tests.Integrations;

public class ObisClientTests
{
    private const string Payload = """
        {"total":1221,"results":[{"basisOfRecord":"HumanObservation","datasetName":"Sepetiba Bay survey",
        "date_year":2007,"decimalLatitude":-22.94826,"decimalLongitude":-43.97261,"eventDate":"2007-03-20T10:07",
        "individualCount":"5","scientificName":"Sotalia guianensis","id":"002a2e90","dataset_id":"f55166a1",
        "aphiaID":344009,"minimumDepthInMeters":"4"}]}
        """;

    [Fact]
    public async Task Sends_species_area_and_size_and_reads_darwin_core_fields()
    {
        var handler = new RecordingHandler(Payload);
        var client = new ObisClient(new HttpClient(handler) { BaseAddress = new Uri("https://api.obis.org/v3/") });

        var page = await client.GetOccurrencesAsync("Sotalia guianensis", "POLYGON((-55 -35, -25 -35, -25 6, -55 -35))", 200, default);

        var url = handler.LastRequest!.RequestUri!.AbsoluteUri;
        Assert.StartsWith("https://api.obis.org/v3/occurrence?", url);
        Assert.Contains("scientificname=Sotalia%20guianensis", url);
        Assert.Contains("geometry=POLYGON", url);
        Assert.Contains("size=200", url);

        Assert.Equal(1221, page.Total);
        var record = Assert.Single(page.Results);
        Assert.Equal("002a2e90", record.Id);
        Assert.Equal(344009, record.AphiaId);
        Assert.Equal(4, record.MinimumDepth);
        Assert.Equal(2007, record.Year);
    }

    [Fact]
    public async Task Caps_page_size_to_protect_the_public_api()
    {
        var handler = new RecordingHandler("""{"total":0,"results":[]}""");
        var client = new ObisClient(new HttpClient(handler) { BaseAddress = new Uri("https://api.obis.org/v3/") });

        await client.GetOccurrencesAsync("Orcinus orca", "POINT(0 0)", 999_999, default);

        Assert.Contains("size=5000", handler.LastRequest!.RequestUri!.ToString());
    }

    [Fact]
    public async Task Throws_when_obis_returns_an_error()
    {
        var handler = new RecordingHandler("oops", HttpStatusCode.ServiceUnavailable);
        var client = new ObisClient(new HttpClient(handler) { BaseAddress = new Uri("https://api.obis.org/v3/") });

        await Assert.ThrowsAsync<HttpRequestException>(() => client.GetOccurrencesAsync("Orcinus orca", "POINT(0 0)", 10, default));
    }

    private sealed class RecordingHandler(string body, HttpStatusCode status = HttpStatusCode.OK) : HttpMessageHandler
    {
        public HttpRequestMessage? LastRequest { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            LastRequest = request;
            return Task.FromResult(new HttpResponseMessage(status)
            {
                Content = new StringContent(body, Encoding.UTF8, "application/json")
            });
        }
    }
}
