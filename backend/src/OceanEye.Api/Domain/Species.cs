namespace OceanEye.Api.Domain;

public enum SpeciesGroup
{
    Whale,
    Dolphin,
    Shark,
    Ray,
    SeaTurtle,
    Sirenian,
    Fish,
    Seabird
}

/// <summary>Categorias da Lista Vermelha da IUCN, da menos para a mais ameaçada.</summary>
public enum ConservationStatus
{
    DataDeficient,
    LeastConcern,
    NearThreatened,
    Vulnerable,
    Endangered,
    CriticallyEndangered
}

public static class ConservationStatuses
{
    /// <summary>
    /// Categorias "ameaçadas" da IUCN. Lista explícita porque o status é gravado como texto
    /// e comparar com &gt;= no banco ordenaria alfabeticamente.
    /// </summary>
    public static readonly ConservationStatus[] Threatened =
    [
        ConservationStatus.Vulnerable,
        ConservationStatus.Endangered,
        ConservationStatus.CriticallyEndangered
    ];
}

public class Species
{
    public int Id { get; set; }
    public required string ScientificName { get; set; }
    public required string CommonName { get; set; }
    public required string CommonNameEn { get; set; }
    public int AphiaId { get; set; }
    public SpeciesGroup Group { get; set; }
    public ConservationStatus Status { get; set; }
    public int StatusAssessmentYear { get; set; }
    public required string Description { get; set; }
    public double? MaxLengthMeters { get; set; }
    public string? Habitat { get; set; }

    public List<Occurrence> Occurrences { get; set; } = [];

    public bool IsThreatened => ConservationStatuses.Threatened.Contains(Status);
}
