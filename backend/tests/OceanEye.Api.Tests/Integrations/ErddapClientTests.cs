using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using OceanEye.Api.Integrations.Erddap;
using Polly.CircuitBreaker;
using Polly.Timeout;

namespace OceanEye.Api.Tests.Integrations;

public class ErddapClientTests
{
    public static TheoryData<Exception> Failures() => new()
    {
        new TimeoutRejectedException(),
        new BrokenCircuitException(),
        new HttpRequestException("sem rede"),
        new TaskCanceledException(),
    };

    [Theory]
    [MemberData(nameof(Failures))]
    public async Task Returns_no_reading_instead_of_throwing_when_noaa_fails(Exception failure)
    {
        var client = new ErddapClient(
            new HttpClient(new ThrowingHandler(failure)) { BaseAddress = new Uri("https://coastwatch.noaa.gov/erddap/") },
            new MemoryCache(new MemoryCacheOptions()),
            NullLogger<ErddapClient>.Instance);

        var series = await client.GetRecentAsync(-23.0, -43.1, 30, CancellationToken.None);

        Assert.Null(series);
    }

    [Fact]
    public async Task Lets_the_callers_own_cancellation_through()
    {
        using var cts = new CancellationTokenSource();
        await cts.CancelAsync();
        var client = new ErddapClient(
            new HttpClient(new ThrowingHandler(new TaskCanceledException())) { BaseAddress = new Uri("https://coastwatch.noaa.gov/erddap/") },
            new MemoryCache(new MemoryCacheOptions()),
            NullLogger<ErddapClient>.Instance);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => client.GetRecentAsync(-23.0, -43.1, 30, cts.Token));
    }

    private sealed class ThrowingHandler(Exception failure) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromException<HttpResponseMessage>(failure);
    }
}
