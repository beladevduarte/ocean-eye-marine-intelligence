using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using OceanEye.Api.Data;
using OceanEye.Api.Domain;
using OceanEye.Api.Integrations.Obis;

namespace OceanEye.Api.Features.Ingestion;

public record IngestionReport(
    int SpeciesId,
    string ScientificName,
    int AvailableAtSource,
    int Received,
    int Inserted,
    int AlreadyStored,
    int Discarded,
    DateTimeOffset FinishedAt,
    string? Error = null);

/// <summary>Últimas execuções de ingestão, para o painel mostrar quando os dados foram atualizados.</summary>
public class IngestionLog
{
    private readonly ConcurrentQueue<IngestionReport> _reports = new();

    public void Add(IngestionReport report)
    {
        _reports.Enqueue(report);
        while (_reports.Count > 100) _reports.TryDequeue(out _);
    }

    public IReadOnlyList<IngestionReport> Recent() => _reports.Reverse().ToList();
}

public class ObisIngestionService(
    OceanEyeDbContext db,
    IObisClient obis,
    IOptions<ObisOptions> options,
    IngestionLog log,
    ILogger<ObisIngestionService> logger)
{
    public async Task<IngestionReport> IngestSpeciesAsync(Species species, string? areaWkt, int? limit, CancellationToken ct)
    {
        var area = string.IsNullOrWhiteSpace(areaWkt) ? options.Value.DefaultArea : areaWkt;
        var size = limit ?? options.Value.RecordsPerSpecies;

        try
        {
            var page = await obis.GetOccurrencesAsync(species.ScientificName, area, size, ct);

            var mapped = page.Results
                .Select(r => ObisMapper.ToOccurrence(r, species.Id))
                .OfType<Occurrence>()
                .DistinctBy(o => o.ExternalId)
                .ToList();

            var ids = mapped.Select(o => o.ExternalId).ToList();
            var existing = await db.Occurrences
                .Where(o => o.Source == OccurrenceSource.Obis && ids.Contains(o.ExternalId))
                .Select(o => o.ExternalId)
                .ToHashSetAsync(ct);

            var toInsert = mapped.Where(o => !existing.Contains(o.ExternalId)).ToList();
            db.Occurrences.AddRange(toInsert);
            await db.SaveChangesAsync(ct);

            var report = new IngestionReport(
                species.Id, species.ScientificName, page.Total, page.Results.Count,
                toInsert.Count, existing.Count, page.Results.Count - mapped.Count, DateTimeOffset.UtcNow);

            logger.LogInformation("OBIS {Species}: {Inserted} novos, {Existing} já existentes, {Discarded} descartados",
                species.ScientificName, report.Inserted, report.AlreadyStored, report.Discarded);

            log.Add(report);
            return report;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException
                                   && !ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Falha ao consultar o OBIS para {Species}", species.ScientificName);
            var report = new IngestionReport(species.Id, species.ScientificName, 0, 0, 0, 0, 0, DateTimeOffset.UtcNow,
                "O OBIS não respondeu. Os registros já guardados continuam disponíveis.");
            log.Add(report);
            return report;
        }
    }
}
