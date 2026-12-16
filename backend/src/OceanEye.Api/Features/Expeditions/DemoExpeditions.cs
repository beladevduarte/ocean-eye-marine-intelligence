using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Geometries;
using OceanEye.Api.Data;
using OceanEye.Api.Domain;
using OceanEye.Api.Integrations.Obis;

namespace OceanEye.Api.Features.Expeditions;

/// <summary>
/// Três missões fictícias para demonstrar o módulo. Embarcações e observações são inventadas
/// e todas carregam <see cref="Expedition.IsDemo"/>, que a interface mostra como "Demonstração".
/// </summary>
public static class DemoExpeditions
{
    public static async Task SeedAsync(OceanEyeDbContext db, TimeProvider clock, CancellationToken ct)
    {
        if (await db.Expeditions.AnyAsync(ct)) return;

        var species = await db.Species.ToDictionaryAsync(s => s.ScientificName, s => s.Id, ct);
        var today = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);
        var now = clock.GetUtcNow();

        var abrolhos = new Expedition
        {
            Name = "Temporada de jubartes — Abrolhos",
            Vessel = "Navio de pesquisa Tétis (fictício)",
            Region = "Banco dos Abrolhos, BA",
            Objective = "Fotoidentificação de jubartes e gravação de cantos durante a temporada reprodutiva.",
            Status = ExpeditionStatus.Completed,
            StartDate = today.AddDays(-150),
            EndDate = today.AddDays(-60),
            Equipment = ["Hidrofone SoundTrap", "Drone com câmera 4K", "CTD", "Binóculos estabilizados"],
            IsDemo = true
        };

        var arraial = new Expedition
        {
            Name = "Cruzeiro de ressurgência — Cabo Frio",
            Vessel = "Lancha oceanográfica Ressurgir (fictícia)",
            Region = "Arraial do Cabo e Cabo Frio, RJ",
            Objective = "Relacionar a água fria da ressurgência com a presença de raias-manta e golfinhos.",
            Status = ExpeditionStatus.Active,
            StartDate = today.AddDays(-6),
            Equipment = ["CTD", "Termistores em linha", "Câmera subaquática", "Rede de plâncton"],
            IsDemo = true
        };

        var noronha = new Expedition
        {
            Name = "Censo de tartarugas — Fernando de Noronha",
            Vessel = "Veleiro Maré Alta (fictício)",
            Region = "Fernando de Noronha, PE",
            Objective = "Contagem de tartarugas-verdes e de-pente em mergulhos de transecto.",
            Status = ExpeditionStatus.Planned,
            StartDate = today.AddDays(30),
            EndDate = today.AddDays(44),
            Equipment = ["Equipamento de mergulho", "Câmera 360°", "GPS de mão"],
            IsDemo = true
        };

        db.Expeditions.AddRange(abrolhos, arraial, noronha);
        await db.SaveChangesAsync(ct);

        Observation Obs(Expedition e, string scientific, double lat, double lon, DateTimeOffset at, int n, string behavior, double? temp, string notes) => new()
        {
            ExpeditionId = e.Id,
            SpeciesId = species[scientific],
            Location = ObisMapper.Geometry.CreatePoint(new Coordinate(lon, lat)),
            ObservedAt = at,
            Individuals = n,
            Behavior = behavior,
            Notes = notes,
            Observer = "Equipe de bordo",
            WaterTemperatureC = temp
        };

        var start = abrolhos.StartDate.ToDateTime(new TimeOnly(9, 0));
        var observations = new List<Observation>
        {
            Obs(abrolhos, "Megaptera novaeangliae", -17.96, -38.69, new DateTimeOffset(start.AddDays(3), TimeSpan.Zero), 3, "Mãe com filhote e escorte", 25.8, "Filhote saltando perto da embarcação."),
            Obs(abrolhos, "Megaptera novaeangliae", -18.05, -38.62, new DateTimeOffset(start.AddDays(19), TimeSpan.Zero), 5, "Grupo competitivo", 25.4, "Canto captado pelo hidrofone por 40 minutos."),
            Obs(abrolhos, "Chelonia mydas", -17.98, -38.71, new DateTimeOffset(start.AddDays(25), TimeSpan.Zero), 1, "Alimentação no recife", 26.1, "Adulto pastando sobre algas."),
            Obs(abrolhos, "Sotalia guianensis", -17.74, -39.18, new DateTimeOffset(start.AddDays(40), TimeSpan.Zero), 8, "Deslocamento", 26.0, "Grupo próximo à costa de Caravelas."),
            Obs(arraial, "Mobula birostris", -23.02, -41.97, now.AddDays(-4), 2, "Alimentação na superfície", 18.2, "Água fria da ressurgência, muito plâncton visível."),
            Obs(arraial, "Tursiops truncatus", -22.97, -42.01, now.AddDays(-2), 12, "Deslocamento rápido", 19.0, "Grupo acompanhou a proa por 10 minutos."),
            Obs(arraial, "Spheniscus magellanicus", -22.93, -42.04, now.AddDays(-1), 1, "Descansando na superfície", 18.6, "Jovem aparentemente saudável."),
        };

        db.Observations.AddRange(observations);
        await db.SaveChangesAsync(ct);

        var byId = new[] { abrolhos, arraial }.ToDictionary(e => e.Id);
        db.Occurrences.AddRange(observations.Select(o => ExpeditionEndpoints.ToOccurrence(o, byId[o.ExpeditionId])));
        await db.SaveChangesAsync(ct);
    }
}
