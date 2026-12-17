using NetTopologySuite.Geometries;

namespace OceanEye.Api.Domain;

public enum ExpeditionStatus
{
    Planned,
    Active,
    Completed
}

public class Expedition
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public required string Vessel { get; set; }
    public required string Objective { get; set; }
    public required string Region { get; set; }
    public ExpeditionStatus Status { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public List<string> Equipment { get; set; } = [];

    /// <summary>Missões criadas pelo seed para demonstrar o módulo. A interface as identifica como demonstração.</summary>
    public bool IsDemo { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<Observation> Observations { get; set; } = [];
}

/// <summary>Avistamento registrado em campo. Também vira uma ocorrência para aparecer no mapa.</summary>
public class Observation
{
    public int Id { get; set; }
    public int ExpeditionId { get; set; }
    public Expedition? Expedition { get; set; }
    public int SpeciesId { get; set; }
    public Species? Species { get; set; }
    public DateTimeOffset ObservedAt { get; set; }
    public required Point Location { get; set; }
    public int Individuals { get; set; } = 1;
    public string? Behavior { get; set; }
    public string? Notes { get; set; }
    public required string Observer { get; set; }
    public double? WaterTemperatureC { get; set; }

    /// <summary>Equipamento usado no registro (binóculo, hidrofone, drone...). Livre, até 120 caracteres.</summary>
    public string? Equipment { get; set; }

    /// <summary>
    /// Identificador gerado no aparelho de campo no momento do registro. Com ele o envio pode ser
    /// repetido quantas vezes for preciso (sinal caindo no meio do caminho) sem duplicar o avistamento.
    /// </summary>
    public Guid? ClientId { get; set; }
}
