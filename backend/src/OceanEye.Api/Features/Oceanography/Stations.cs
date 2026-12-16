namespace OceanEye.Api.Features.Oceanography;

public record Station(
    string Id,
    string Name,
    string Region,
    double Latitude,
    double Longitude,
    string Description,
    double BaseSalinity,
    double BaseOxygen);

/// <summary>
/// Pontos de monitoramento em áreas marinhas conhecidas da costa brasileira.
/// As coordenadas ficam no mar, para a grade de temperatura da NOAA ter valor.
/// </summary>
public static class Stations
{
    public static IReadOnlyList<Station> All { get; } =
    [
        new("abrolhos", "Banco dos Abrolhos", "Bahia", -17.97, -38.70,
            "Maior complexo de recifes do Atlântico Sul e berçário da baleia-jubarte.", 36.8, 6.4),
        new("noronha", "Fernando de Noronha", "Pernambuco", -3.85, -32.42,
            "Arquipélago oceânico com população residente de golfinhos-rotadores.", 36.2, 6.3),
        new("arraial", "Arraial do Cabo", "Rio de Janeiro", -23.00, -41.95,
            "Ressurgência costeira: água fria e rica em nutrientes sobe do fundo no verão.", 35.6, 6.9),
        new("laguna", "Laguna", "Santa Catarina", -28.60, -48.55,
            "Área de berçário da baleia-franca-austral e de pesca cooperativa com golfinhos.", 34.9, 7.1),
        new("spsp", "São Pedro e São Paulo", "Atlântico Equatorial", 0.92, -29.35,
            "Arquipélago remoto sobre a dorsal meso-atlântica, rota de tubarões-baleia.", 36.0, 6.2),
    ];

    public static Station? Find(string id) => All.FirstOrDefault(s => s.Id.Equals(id, StringComparison.OrdinalIgnoreCase));
}
