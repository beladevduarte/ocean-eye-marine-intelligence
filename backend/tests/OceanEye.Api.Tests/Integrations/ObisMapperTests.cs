using System.Text.Json;
using OceanEye.Api.Domain;
using OceanEye.Api.Integrations.Obis;

namespace OceanEye.Api.Tests.Integrations;

public class ObisMapperTests
{
    private static ObisOccurrence Valid(Func<ObisOccurrence, ObisOccurrence>? change = null)
    {
        var record = new ObisOccurrence
        {
            Id = "036a0ecf",
            Latitude = -22.35,
            Longitude = -41.43,
            EventDate = "2007-03-20T10:07",
            Year = 2007,
            DatasetName = "Projeto Boto Cinza"
        };
        return change is null ? record : change(record);
    }

    [Fact]
    public void Maps_coordinates_as_longitude_latitude_point()
    {
        var occurrence = ObisMapper.ToOccurrence(Valid(), speciesId: 6)!;

        Assert.Equal(-41.43, occurrence.Location.X);
        Assert.Equal(-22.35, occurrence.Location.Y);
        Assert.Equal(4326, occurrence.Location.SRID);
        Assert.Equal(OccurrenceSource.Obis, occurrence.Source);
        Assert.Equal("036a0ecf", occurrence.ExternalId);
        Assert.Equal(6, occurrence.SpeciesId);
    }

    [Theory]
    [InlineData(null, -41.0)]
    [InlineData(-22.0, null)]
    [InlineData(95.0, -41.0)]
    [InlineData(-22.0, 181.0)]
    public void Discards_records_without_valid_coordinates(double? lat, double? lon)
    {
        var record = Valid(r => r with { Latitude = lat, Longitude = lon });

        Assert.Null(ObisMapper.ToOccurrence(record, 1));
    }

    [Fact]
    public void Discards_records_without_identifier()
    {
        Assert.Null(ObisMapper.ToOccurrence(Valid(r => r with { Id = " " }), 1));
    }

    [Theory]
    [InlineData("2007-03-20", 2007, 3, 20)]
    [InlineData("2007-03-20T10:07", 2007, 3, 20)]
    [InlineData("2007-03-20 10:07:00", 2007, 3, 20)]
    [InlineData("2007-03-20/2007-03-22", 2007, 3, 20)]
    public void Parses_event_dates_with_known_day(string raw, int year, int month, int day)
    {
        Assert.Equal(new DateOnly(year, month, day), ObisMapper.ParseEventDate(raw));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("2007")]
    [InlineData("2007-03")]
    [InlineData("2007-03/2007-04")]
    [InlineData("20/03/2007")]
    [InlineData("2007-13-40")]
    public void Keeps_date_empty_when_the_day_is_unknown(string? raw)
    {
        Assert.Null(ObisMapper.ParseEventDate(raw));
    }

    [Fact]
    public void Uses_year_from_source_when_date_is_partial()
    {
        var occurrence = ObisMapper.ToOccurrence(Valid(r => r with { EventDate = "1998-07", Year = 1998 }), 1)!;

        Assert.Null(occurrence.EventDate);
        Assert.Equal(1998, occurrence.Year);
    }

    [Fact]
    public void Prefers_computed_depth_then_average_of_range()
    {
        Assert.Equal(40, ObisMapper.ResolveDepth(Valid(r => r with { Depth = 40, MinimumDepth = 10, MaximumDepth = 20 })));
        Assert.Equal(15, ObisMapper.ResolveDepth(Valid(r => r with { MinimumDepth = 10, MaximumDepth = 20 })));
        Assert.Equal(10, ObisMapper.ResolveDepth(Valid(r => r with { MinimumDepth = 10 })));
        Assert.Null(ObisMapper.ResolveDepth(Valid()));
    }

    [Theory]
    [InlineData(-5.0)]
    [InlineData(12000.0)]
    public void Ignores_impossible_depths(double depth)
    {
        Assert.Null(ObisMapper.ResolveDepth(Valid(r => r with { Depth = depth })));
    }

    [Theory]
    [InlineData("5", 5)]
    [InlineData("\"8\"", 8)]
    [InlineData("\"3.0\"", 3)]
    [InlineData("\"several\"", null)]
    [InlineData("null", null)]
    [InlineData("-1", null)]
    public void Reads_individual_count_as_number_or_text(string json, int? expected)
    {
        var element = JsonDocument.Parse(json).RootElement;

        Assert.Equal(expected, ObisMapper.ParseCount(element));
    }
}
