using NetTopologySuite.Geometries;

namespace OceanEye.Api.Domain;

public enum OccurrenceSource
{
    Obis,
    Expedition
}

/// <summary>
/// Registro de que um animal foi visto num lugar e numa data. Não é posição em tempo real.
/// </summary>
public class Occurrence
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public int SpeciesId { get; set; }
    public Species? Species { get; set; }

    public OccurrenceSource Source { get; set; }

    /// <summary>Identificador na fonte (id do OBIS ou da observação de campo). Garante ingestão idempotente.</summary>
    public required string ExternalId { get; set; }

    public required Point Location { get; set; }
    public DateOnly? EventDate { get; set; }
    public int? Year { get; set; }
    public double? DepthMeters { get; set; }
    public int? IndividualCount { get; set; }
    public string? BasisOfRecord { get; set; }
    public string? DatasetName { get; set; }
    public string? DatasetId { get; set; }
    public string? Institution { get; set; }
    public DateTimeOffset IngestedAt { get; set; } = DateTimeOffset.UtcNow;
}
