using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using OceanEye.Api.Data;
using OceanEye.Api.Domain;
using OceanEye.Api.Integrations.Obis;

namespace OceanEye.Api.Features.Ingestion;

/// <summary>
/// Na primeira execução, busca no OBIS os registros das espécies que ainda não têm nenhum.
/// Roda em segundo plano para a API ficar disponível enquanto os dados chegam.
/// </summary>
public class StartupIngestionWorker(
    IServiceScopeFactory scopes,
    IOptions<ObisOptions> options,
    ILogger<StartupIngestionWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Value.IngestOnStartup) return;

        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<OceanEyeDbContext>();
        var ingestion = scope.ServiceProvider.GetRequiredService<ObisIngestionService>();

        var pending = await db.Species
            .Where(s => !s.Occurrences.Any(o => o.Source == OccurrenceSource.Obis))
            .OrderBy(s => s.Id)
            .ToListAsync(stoppingToken);

        if (pending.Count == 0) return;

        logger.LogInformation("Buscando registros do OBIS para {Count} espécies", pending.Count);

        foreach (var species in pending)
        {
            if (stoppingToken.IsCancellationRequested) break;
            await ingestion.IngestSpeciesAsync(species, null, null, stoppingToken);
        }
    }
}
