using Microsoft.EntityFrameworkCore;
using OceanEye.Api.Data;
using OceanEye.Api.Features.Expeditions;

namespace OceanEye.Api.Features.Ingestion;

public record ObisIngestionRequest(int[]? SpeciesIds, string? AreaWkt, int? Limit);

public static class IngestionEndpoints
{
    public static RouteGroupBuilder MapIngestionEndpoints(this RouteGroupBuilder api)
    {
        var group = api.MapGroup("/ingestion").WithTags("Ingestão");

        group.MapPost("/obis", IngestAsync).AddEndpointFilter<ApiKeyFilter>()
            .WithSummary("Busca registros no OBIS e grava os novos. Pode ser repetido sem duplicar dados.");

        group.MapGet("/runs", (IngestionLog log) => Results.Ok(log.Recent()))
            .WithSummary("Últimas execuções de ingestão");

        return api;
    }

    private static async Task<IResult> IngestAsync(
        ObisIngestionRequest request,
        OceanEyeDbContext db,
        ObisIngestionService ingestion,
        CancellationToken ct)
    {
        if (request.Limit is < 1 or > 5000)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["limit"] = ["Use entre 1 e 5000 registros por espécie."] });

        var query = db.Species.AsQueryable();
        if (request.SpeciesIds is { Length: > 0 } ids) query = query.Where(s => ids.Contains(s.Id));

        var species = await query.OrderBy(s => s.Id).ToListAsync(ct);
        if (species.Count == 0) return Results.NotFound();

        var reports = new List<IngestionReport>();
        foreach (var item in species)
            reports.Add(await ingestion.IngestSpeciesAsync(item, request.AreaWkt, request.Limit, ct));

        return Results.Ok(reports);
    }
}
