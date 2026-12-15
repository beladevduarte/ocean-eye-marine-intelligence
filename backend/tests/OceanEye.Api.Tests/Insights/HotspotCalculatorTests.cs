using OceanEye.Api.Features.Insights;
using OceanEye.Api.Features.Occurrences;

namespace OceanEye.Api.Tests.Insights;

public class HotspotCalculatorTests
{
    [Fact]
    public void Groups_points_into_grid_cells_ordered_by_density()
    {
        GeoPoint[] points =
        [
            new(-41.2, -22.8, 1), new(-41.9, -22.1, 2), new(-41.5, -22.5, 1), // célula (-42,-23)
            new(-38.3, -12.7, 3)                                               // célula (-39,-13)
        ];

        var hotspots = HotspotCalculator.Compute(points, 1.0, top: 10);

        Assert.Equal(2, hotspots.Count);
        var densest = hotspots[0];
        Assert.Equal(3, densest.Records);
        Assert.Equal(2, densest.DistinctSpecies);
        Assert.Equal((-42, -23, -41, -22), (densest.MinLon, densest.MinLat, densest.MaxLon, densest.MaxLat));
        Assert.Equal(-41.5, densest.CenterLon);
        Assert.Equal(1.0, densest.Intensity);
        Assert.Equal(0.333, hotspots[1].Intensity);
    }

    [Fact]
    public void Negative_coordinates_fall_in_the_cell_below_not_toward_zero()
    {
        var hotspot = Assert.Single(HotspotCalculator.Compute([new GeoPoint(-0.1, -0.1, 1)], 1.0, 5));

        Assert.Equal(-1, hotspot.MinLon);
        Assert.Equal(-1, hotspot.MinLat);
    }

    [Fact]
    public void Returns_only_the_requested_number_of_cells()
    {
        var points = Enumerable.Range(0, 30).Select(i => new GeoPoint(i * 2, 0.5, 1));

        Assert.Equal(5, HotspotCalculator.Compute(points, 1.0, 5).Count);
    }

    [Fact]
    public void Empty_input_returns_no_hotspots()
    {
        Assert.Empty(HotspotCalculator.Compute([], 0.5, 10));
    }

    [Fact]
    public void Rejects_non_positive_cell_size()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => HotspotCalculator.Compute([], 0, 10));
    }
}

public class BoundingBoxTests
{
    [Fact]
    public void Parses_min_lon_min_lat_max_lon_max_lat()
    {
        Assert.True(BoundingBox.TryParse("-48.5, -28, -40.0,-20.25", out var box));
        Assert.Equal(new BoundingBox(-48.5, -28, -40, -20.25), box);
    }

    [Theory]
    [InlineData("")]
    [InlineData("1,2,3")]
    [InlineData("a,b,c,d")]
    [InlineData("-40,-20,-48,-28")]
    [InlineData("-200,-20,-40,-10")]
    [InlineData("-48,-95,-40,-10")]
    public void Rejects_malformed_or_inverted_boxes(string raw)
    {
        Assert.False(BoundingBox.TryParse(raw, out _));
    }
}
