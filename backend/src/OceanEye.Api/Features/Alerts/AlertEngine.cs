using OceanEye.Api.Domain;
using OceanEye.Api.Features.Oceanography;

namespace OceanEye.Api.Features.Alerts;

public enum AlertSeverity
{
    Info,
    Warning,
    Critical
}

public record Alert(
    string Id,
    AlertSeverity Severity,
    string Category,
    string Title,
    string Detail,
    string? StationId,
    int? ExpeditionId,
    string Origin,
    DateTimeOffset At);

public record ThreatenedSighting(
    int ExpeditionId,
    string ExpeditionName,
    string CommonName,
    ConservationStatus Status,
    int Individuals,
    DateTimeOffset ObservedAt,
    bool IsDemo);

/// <summary>
/// Regras de monitoramento. Os limites são simplificações didáticas, documentadas no README:
/// o NOAA Coral Reef Watch usa a média climatológica de cada pixel, não um valor fixo.
/// </summary>
public static class AlertEngine
{
    public const double ThermalStressC = 29.0;
    public const double ThermalWatchC = 28.0;
    public const double HypoxiaMgL = 4.5;

    public static IReadOnlyList<Alert> Evaluate(
        IEnumerable<StationSnapshotDto> stations,
        IEnumerable<ThreatenedSighting> sightings,
        DateTimeOffset now)
    {
        var alerts = new List<Alert>();

        foreach (var s in stations)
        {
            if (s.SeaSurfaceTemperature is { } sst)
            {
                var at = new DateTimeOffset(sst.Date.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero);
                if (sst.Value >= ThermalStressC)
                    alerts.Add(new($"sst-{s.Id}", AlertSeverity.Critical, "Temperatura",
                        $"Estresse térmico em {s.Name}",
                        $"Superfície do mar a {sst.Value:F1} °C, acima de {ThermalStressC:F0} °C: risco de branqueamento de corais.",
                        s.Id, null, "measured", at));
                else if (sst.Value >= ThermalWatchC)
                    alerts.Add(new($"sst-{s.Id}", AlertSeverity.Warning, "Temperatura",
                        $"Água quente em {s.Name}",
                        $"Superfície do mar a {sst.Value:F1} °C. Vale acompanhar os próximos dias.",
                        s.Id, null, "measured", at));
            }

            var oxygen = s.Telemetry.FirstOrDefault(t => t.Metric == SimulatedMetric.DissolvedOxygen);
            if (oxygen is not null && oxygen.Value < HypoxiaMgL)
                alerts.Add(new($"do-{s.Id}", AlertSeverity.Warning, "Qualidade da água",
                    $"Oxigênio baixo em {s.Name}",
                    $"Oxigênio dissolvido em {oxygen.Value:F1} mg/L, abaixo de {HypoxiaMgL:F1} mg/L.",
                    s.Id, null, "simulated", now));
        }

        foreach (var sight in sightings.Where(x => now - x.ObservedAt <= TimeSpan.FromDays(30)))
        {
            var critical = sight.Status is ConservationStatus.Endangered or ConservationStatus.CriticallyEndangered;
            alerts.Add(new($"sighting-{sight.ExpeditionId}-{sight.ObservedAt.ToUnixTimeSeconds()}",
                critical ? AlertSeverity.Critical : AlertSeverity.Info, "Espécie ameaçada",
                $"{sight.CommonName} avistada",
                $"{sight.Individuals} indivíduo(s) registrados por {sight.ExpeditionName}. Espécie ameaçada segundo a IUCN.",
                null, sight.ExpeditionId, sight.IsDemo ? "demo" : "field", sight.ObservedAt));
        }

        return alerts
            .OrderByDescending(a => a.Severity)
            .ThenByDescending(a => a.At)
            .ToList();
    }
}
