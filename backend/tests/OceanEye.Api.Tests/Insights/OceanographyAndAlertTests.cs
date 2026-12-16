using System.Text.Json;
using OceanEye.Api.Domain;
using OceanEye.Api.Features.Alerts;
using OceanEye.Api.Features.Oceanography;
using OceanEye.Api.Integrations.Erddap;

namespace OceanEye.Api.Tests.Insights;

public class TelemetrySimulatorTests
{
    private static readonly Station Abrolhos = Stations.Find("abrolhos")!;

    [Fact]
    public void Same_hour_always_produces_the_same_value()
    {
        var t = new DateTimeOffset(2026, 12, 1, 14, 0, 0, TimeSpan.Zero);

        Assert.Equal(TelemetrySimulator.ValueAt(Abrolhos, SimulatedMetric.Salinity, t),
                     TelemetrySimulator.ValueAt(Abrolhos, SimulatedMetric.Salinity, t));
    }

    [Theory]
    [InlineData(SimulatedMetric.Salinity, 33, 38)]
    [InlineData(SimulatedMetric.DissolvedOxygen, 2.5, 8.5)]
    [InlineData(SimulatedMetric.Turbidity, 0, 6)]
    public void Values_stay_in_a_physically_plausible_range(SimulatedMetric metric, double min, double max)
    {
        var start = new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
        foreach (var station in Stations.All)
        foreach (var p in TelemetrySimulator.Series(station, metric, start.AddDays(120), 24 * 120))
            Assert.InRange(p.Value, min, max);
    }

    [Fact]
    public void Series_is_hourly_and_ends_at_the_current_hour()
    {
        var end = new DateTimeOffset(2026, 12, 16, 10, 37, 0, TimeSpan.Zero);
        var series = TelemetrySimulator.Series(Abrolhos, SimulatedMetric.Turbidity, end, 48);

        Assert.Equal(48, series.Count);
        Assert.Equal(new DateTimeOffset(2026, 12, 16, 10, 0, 0, TimeSpan.Zero), series[^1].Timestamp);
        Assert.Equal(TimeSpan.FromHours(1), series[1].Timestamp - series[0].Timestamp);
    }
}

public class ErddapParserTests
{
    [Fact]
    public void Reads_rows_and_skips_land_or_cloud_pixels()
    {
        var json = """
            {"table":{"columnNames":["time","latitude","longitude","analysed_sst"],
            "rows":[["2026-12-12T12:00:00Z",-17.975,-38.725,27.05],
                    ["2026-12-13T12:00:00Z",-17.975,-38.725,null],
                    ["2026-12-14T12:00:00Z",-17.975,-38.725,27.12]]}}
            """;

        var series = ErddapClient.Parse(JsonDocument.Parse(json));

        Assert.Equal(2, series.Readings.Count);
        Assert.Equal(new DateOnly(2026, 12, 14), series.Readings[^1].Date);
        Assert.Equal(27.12, series.Readings[^1].TemperatureC);
        Assert.Equal(-38.725, series.GridLongitude);
        Assert.False(series.Stale);
    }
}

public class AlertEngineTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 16, 12, 0, 0, TimeSpan.Zero);

    private static StationSnapshotDto Station(double? sst, double oxygen) => new(
        "abrolhos", "Banco dos Abrolhos", "Bahia", -17.97, -38.7, "",
        sst is null ? null : new MeasuredValue(sst.Value, "°C", "measured", "NOAA", new DateOnly(2026, 12, 15), false),
        [new SimulatedValue(SimulatedMetric.DissolvedOxygen, "Oxigênio dissolvido", oxygen, "mg/L", "simulated")]);

    [Theory]
    [InlineData(29.4, AlertSeverity.Critical)]
    [InlineData(28.2, AlertSeverity.Warning)]
    public void Warm_water_raises_thermal_alerts(double sst, AlertSeverity expected)
    {
        var alert = Assert.Single(AlertEngine.Evaluate([Station(sst, 6.5)], [], Now));

        Assert.Equal(expected, alert.Severity);
        Assert.Equal("measured", alert.Origin);
    }

    [Fact]
    public void Normal_conditions_raise_nothing()
    {
        Assert.Empty(AlertEngine.Evaluate([Station(26.0, 6.5), Station(null, 6.5)], [], Now));
    }

    [Fact]
    public void Low_simulated_oxygen_is_flagged_as_simulated()
    {
        var alert = Assert.Single(AlertEngine.Evaluate([Station(26.0, 3.9)], [], Now));

        Assert.Equal("simulated", alert.Origin);
        Assert.Equal("Qualidade da água", alert.Category);
    }

    [Fact]
    public void Recent_sightings_of_endangered_species_are_critical_and_old_ones_are_ignored()
    {
        ThreatenedSighting[] sightings =
        [
            new(1, "Cruzeiro", "Raia-manta-oceânica", ConservationStatus.Endangered, 2, Now.AddDays(-3), false),
            new(1, "Cruzeiro", "Toninha", ConservationStatus.Vulnerable, 1, Now.AddDays(-1), false),
            new(2, "Antiga", "Tubarão-baleia", ConservationStatus.Endangered, 1, Now.AddDays(-45), false)
        ];

        var alerts = AlertEngine.Evaluate([], sightings, Now);

        Assert.Equal(2, alerts.Count);
        Assert.Equal(AlertSeverity.Critical, alerts[0].Severity);
        Assert.Contains("Raia-manta", alerts[0].Title);
        Assert.Equal(AlertSeverity.Info, alerts[1].Severity);
    }
}
