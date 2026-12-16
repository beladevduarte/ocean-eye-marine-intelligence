namespace OceanEye.Api.Features.Oceanography;

public enum SimulatedMetric
{
    Salinity,
    DissolvedOxygen,
    Turbidity
}

public record MetricInfo(SimulatedMetric Metric, string Label, string Unit);

public record TelemetryPoint(DateTimeOffset Timestamp, double Value);

/// <summary>
/// Telemetria simulada de boia: ciclo diário + maré semidiurna + ruído determinístico.
/// O mesmo horário sempre gera o mesmo valor, então gráficos e alertas são estáveis entre chamadas.
/// Os valores são marcados como "simulated" em toda resposta da API.
/// </summary>
public static class TelemetrySimulator
{
    public static readonly IReadOnlyList<MetricInfo> Metrics =
    [
        new(SimulatedMetric.Salinity, "Salinidade", "PSU"),
        new(SimulatedMetric.DissolvedOxygen, "Oxigênio dissolvido", "mg/L"),
        new(SimulatedMetric.Turbidity, "Turbidez", "NTU"),
    ];

    public static double ValueAt(Station station, SimulatedMetric metric, DateTimeOffset time)
    {
        var hours = time.ToUnixTimeSeconds() / 3600.0;
        var daily = Math.Sin(2 * Math.PI * (hours % 24) / 24);
        var tide = Math.Sin(2 * Math.PI * hours / 12.42);
        var noise = Noise(station.Id, metric, (long)Math.Floor(hours));

        var value = metric switch
        {
            SimulatedMetric.Salinity => station.BaseSalinity + 0.25 * tide + 0.08 * noise,
            // Oxigênio cai à noite (respiração sem fotossíntese) e tem quedas ocasionais.
            SimulatedMetric.DissolvedOxygen => station.BaseOxygen + 0.6 * daily + 0.25 * noise - Dip(station.Id, (long)Math.Floor(hours / 24)),
            SimulatedMetric.Turbidity => 1.6 + 0.9 * Math.Abs(tide) + 0.5 * (noise + 1),
            _ => throw new ArgumentOutOfRangeException(nameof(metric))
        };

        return Math.Round(value, 2);
    }

    public static IReadOnlyList<TelemetryPoint> Series(Station station, SimulatedMetric metric, DateTimeOffset end, int hours)
    {
        var last = new DateTimeOffset(end.Year, end.Month, end.Day, end.Hour, 0, 0, TimeSpan.Zero);
        return Enumerable.Range(0, hours)
            .Select(i => last.AddHours(i - hours + 1))
            .Select(t => new TelemetryPoint(t, ValueAt(station, metric, t)))
            .ToList();
    }

    /// <summary>Ruído em [-1, 1] derivado de um hash estável (string.GetHashCode muda a cada execução).</summary>
    private static double Noise(string stationId, SimulatedMetric metric, long bucket)
    {
        unchecked
        {
            ulong h = 1469598103934665603;
            foreach (var c in $"{stationId}:{metric}:{bucket}")
            {
                h ^= c;
                h *= 1099511628211;
            }
            return (h % 20001) / 10000.0 - 1;
        }
    }

    /// <summary>Cerca de um dia em cada dez tem um evento de baixo oxigênio, para o alerta ter o que mostrar.</summary>
    private static double Dip(string stationId, long day) =>
        Noise(stationId, SimulatedMetric.DissolvedOxygen, day * 7919) > 0.8 ? 2.6 : 0;
}
