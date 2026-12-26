using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Geometries;
using OceanEye.Api.Data;
using OceanEye.Api.Domain;
using OceanEye.Api.Integrations.Obis;

namespace OceanEye.Api.Features.Expeditions;

public record ExpeditionSummaryDto(
    int Id, string Name, string Vessel, string Region, string Objective, ExpeditionStatus Status,
    DateOnly StartDate, DateOnly? EndDate, IReadOnlyList<string> Equipment, bool IsDemo,
    int Observations, int Individuals, int SpeciesObserved);

public record ObservationDto(
    int Id, int SpeciesId, string CommonName, string ScientificName, SpeciesGroup Group, ConservationStatus Status,
    DateTimeOffset ObservedAt, double Latitude, double Longitude, int Individuals,
    string? Behavior, string? Notes, string Observer, double? WaterTemperatureC, string? Equipment, Guid? ClientId);

public record ExpeditionDetailDto(ExpeditionSummaryDto Expedition, IReadOnlyList<ObservationDto> Observations);

public record CreateExpeditionRequest(
    [property: Required, StringLength(200, MinimumLength = 3)] string Name,
    [property: Required, StringLength(120, MinimumLength = 2)] string Vessel,
    [property: Required, StringLength(200, MinimumLength = 2)] string Region,
    [property: Required, StringLength(1000, MinimumLength = 5)] string Objective,
    DateOnly StartDate,
    DateOnly? EndDate,
    string[]? Equipment);

public record CreateObservationRequest(
    int SpeciesId,
    DateTimeOffset ObservedAt,
    double Latitude,
    double Longitude,
    int Individuals,
    string? Behavior,
    string? Notes,
    string Observer,
    double? WaterTemperatureC,
    string? Equipment = null,
    Guid? ClientId = null);

public record UpdateStatusRequest(ExpeditionStatus? Status);

public static class ExpeditionEndpoints
{
    public static RouteGroupBuilder MapExpeditionEndpoints(this RouteGroupBuilder api)
    {
        var group = api.MapGroup("/expeditions").WithTags("Expedições");

        group.MapGet("/", ListAsync).WithSummary("Missões com totais de observações");
        group.MapGet("/{id:int}", GetAsync).WithSummary("Missão com o diário de observações");
        group.MapPost("/", CreateAsync).AddEndpointFilter<ApiKeyFilter>().WithSummary("Registra uma nova missão");
        group.MapPatch("/{id:int}/status", UpdateStatusAsync).AddEndpointFilter<ApiKeyFilter>().WithSummary("Muda o status da missão");
        group.MapPost("/{id:int}/observations", AddObservationAsync).AddEndpointFilter<ApiKeyFilter>()
            .WithSummary("Registra um avistamento; ele também aparece no mapa como ocorrência de expedição");

        return api;
    }

    /// <summary>Totais por missão. Filtre antes de projetar: o PostgreSQL não traduz um Where sobre o DTO.</summary>
    private static IQueryable<ExpeditionSummaryDto> Summaries(OceanEyeDbContext db, int? id = null) =>
        db.Expeditions.AsNoTracking().Where(e => id == null || e.Id == id).Select(e => new ExpeditionSummaryDto(
            e.Id, e.Name, e.Vessel, e.Region, e.Objective, e.Status, e.StartDate, e.EndDate, e.Equipment, e.IsDemo,
            e.Observations.Count,
            e.Observations.Sum(o => (int?)o.Individuals) ?? 0,
            e.Observations.Select(o => o.SpeciesId).Distinct().Count()));

    private static async Task<IResult> ListAsync(OceanEyeDbContext db, CancellationToken ct)
    {
        var items = await Summaries(db).ToListAsync(ct);
        // Ativas primeiro, depois as planejadas, depois o histórico.
        var order = new Dictionary<ExpeditionStatus, int>
        {
            [ExpeditionStatus.Active] = 0, [ExpeditionStatus.Planned] = 1, [ExpeditionStatus.Completed] = 2
        };
        return Results.Ok(items.OrderBy(e => order[e.Status]).ThenByDescending(e => e.StartDate).ToList());
    }

    private static async Task<IResult> GetAsync(int id, OceanEyeDbContext db, CancellationToken ct)
    {
        var summary = await Summaries(db, id).FirstOrDefaultAsync(ct);
        if (summary is null) return Results.NotFound();

        var observations = await db.Observations.AsNoTracking()
            .Where(o => o.ExpeditionId == id)
            .OrderByDescending(o => o.ObservedAt)
            .Select(o => new ObservationDto(
                o.Id, o.SpeciesId, o.Species!.CommonName, o.Species.ScientificName, o.Species.Group, o.Species.Status,
                o.ObservedAt, o.Location.Y, o.Location.X, o.Individuals, o.Behavior, o.Notes, o.Observer, o.WaterTemperatureC, o.Equipment, o.ClientId))
            .ToListAsync(ct);

        return Results.Ok(new ExpeditionDetailDto(summary, observations));
    }

    private static async Task<IResult> CreateAsync(CreateExpeditionRequest request, OceanEyeDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var errors = Validate(request);
        if (request.EndDate is { } end && end < request.StartDate)
            errors["endDate"] = ["A data de fim não pode ser antes do início."];
        if (errors.Count > 0) return Results.ValidationProblem(errors);

        var today = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);
        var expedition = new Expedition
        {
            Name = request.Name.Trim(),
            Vessel = request.Vessel.Trim(),
            Region = request.Region.Trim(),
            Objective = request.Objective.Trim(),
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            Equipment = request.Equipment?.Select(x => x.Trim()).Where(x => x.Length > 0).Distinct().Take(20).ToList() ?? [],
            Status = request.StartDate > today ? ExpeditionStatus.Planned : ExpeditionStatus.Active
        };

        db.Expeditions.Add(expedition);
        await db.SaveChangesAsync(ct);
        return Results.Created($"/api/v1/expeditions/{expedition.Id}", new { expedition.Id });
    }

    private static async Task<IResult> UpdateStatusAsync(int id, UpdateStatusRequest request, OceanEyeDbContext db, TimeProvider clock, CancellationToken ct)
    {
        if (request.Status is not { } status)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["status"] = ["Use planned, active ou completed."] });

        var expedition = await db.Expeditions.FirstOrDefaultAsync(e => e.Id == id, ct);
        if (expedition is null) return Results.NotFound();

        expedition.Status = status;
        if (status == ExpeditionStatus.Completed && expedition.EndDate is null)
            expedition.EndDate = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);

        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> AddObservationAsync(
        int id, CreateObservationRequest request, OceanEyeDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var expedition = await db.Expeditions.FirstOrDefaultAsync(e => e.Id == id, ct);
        if (expedition is null) return Results.NotFound();

        // Reenvio do mesmo registro de campo: devolve o que já foi gravado, sem duplicar.
        if (request.ClientId is { } clientId && await ExistingAsync(db, clientId, ct) is { } existing)
            return existing.ExpeditionId == id
                ? Results.Ok(new { existing.Id })
                : Results.Conflict(new { title = "Este registro de campo já foi enviado para outra missão." });

        var errors = new Dictionary<string, string[]>();
        if (expedition.Status == ExpeditionStatus.Completed && !RecordedBeforeClosing(request, expedition))
            errors["status"] = ["A missão já foi encerrada."];
        if (request.Equipment is { Length: > 120 })
            errors["equipment"] = ["Equipamento com até 120 caracteres."];
        if (request.Behavior is { Length: > 200 })
            errors["behavior"] = ["Comportamento com até 200 caracteres."];
        if (request.Notes is { Length: > 2000 })
            errors["notes"] = ["Notas com até 2.000 caracteres."];
        if (request.Latitude is < -90 or > 90 || request.Longitude is < -180 or > 180)
            errors["location"] = ["Latitude entre -90 e 90, longitude entre -180 e 180."];
        if (request.Individuals is < 1 or > 10_000)
            errors["individuals"] = ["Informe entre 1 e 10.000 indivíduos."];
        if (string.IsNullOrWhiteSpace(request.Observer) || request.Observer.Length > 60)
            errors["observer"] = ["Informe quem observou (até 60 caracteres)."];
        if (request.ObservedAt > clock.GetUtcNow().AddMinutes(5))
            errors["observedAt"] = ["A observação não pode estar no futuro."];
        if (request.WaterTemperatureC is < -3 or > 40)
            errors["waterTemperatureC"] = ["Temperatura da água fora do intervalo físico (-3 a 40 °C)."];
        if (!await db.Species.AnyAsync(s => s.Id == request.SpeciesId, ct))
            errors["speciesId"] = ["Espécie não encontrada no catálogo."];
        if (errors.Count > 0) return Results.ValidationProblem(errors);

        var location = ObisMapper.Geometry.CreatePoint(new Coordinate(request.Longitude, request.Latitude));
        var observation = new Observation
        {
            ExpeditionId = id,
            SpeciesId = request.SpeciesId,
            // O PostgreSQL só aceita data com fuso em UTC; quem chama a API pode mandar o fuso local.
            ObservedAt = request.ObservedAt.ToUniversalTime(),
            Location = location,
            Individuals = request.Individuals,
            Behavior = request.Behavior?.Trim(),
            Notes = request.Notes?.Trim(),
            Observer = request.Observer.Trim(),
            WaterTemperatureC = request.WaterTemperatureC,
            Equipment = string.IsNullOrWhiteSpace(request.Equipment) ? null : request.Equipment.Trim(),
            ClientId = request.ClientId
        };

        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(ct) : null;
        db.Observations.Add(observation);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException) when (request.ClientId is not null)
        {
            // Dois envios do mesmo registro chegaram juntos e o índice único barrou o segundo.
            // No PostgreSQL a transação fica inválida depois do erro: desfaz antes de consultar.
            if (tx is not null) await tx.RollbackAsync(ct);
            db.ChangeTracker.Clear();
            var winner = await ExistingAsync(db, request.ClientId.Value, ct);
            if (winner is null) throw;
            return Results.Ok(new { winner.Id });
        }

        db.Occurrences.Add(ToOccurrence(observation, expedition));
        await db.SaveChangesAsync(ct);
        if (tx is not null) await tx.CommitAsync(ct);

        return Results.Created($"/api/v1/expeditions/{id}", new { observation.Id });
    }

    private static Task<Observation?> ExistingAsync(OceanEyeDbContext db, Guid clientId, CancellationToken ct) =>
        db.Observations.AsNoTracking().FirstOrDefaultAsync(o => o.ClientId == clientId, ct);

    /// <summary>
    /// Missão encerrada ainda aceita o que foi registrado em campo antes do fim: o barco pode ter
    /// passado dias sem sinal e a missão ter sido encerrada em terra antes de a fila chegar.
    /// </summary>
    internal static bool RecordedBeforeClosing(CreateObservationRequest request, Expedition expedition) =>
        request.ClientId is not null
        && expedition.EndDate is { } end
        && LocalDate(request) <= end
        && LocalDate(request) >= expedition.StartDate;

    /// <summary>Dia no lugar do avistamento, pelo fuso náutico (15° de longitude por hora).
    /// Em UTC, a noite do último dia no Brasil já cairia no dia seguinte.</summary>
    private static DateOnly LocalDate(CreateObservationRequest request) =>
        DateOnly.FromDateTime(request.ObservedAt.UtcDateTime.AddHours(Math.Round(request.Longitude / 15)));

    /// <summary>Observação de campo vira ocorrência com origem "expedition", para o mapa e os indicadores.</summary>
    internal static Occurrence ToOccurrence(Observation o, Expedition e) => new()
    {
        SpeciesId = o.SpeciesId,
        Source = OccurrenceSource.Expedition,
        ExternalId = $"obs-{o.Id}",
        Location = o.Location,
        EventDate = DateOnly.FromDateTime(o.ObservedAt.UtcDateTime),
        Year = o.ObservedAt.UtcDateTime.Year,
        IndividualCount = o.Individuals,
        BasisOfRecord = "HumanObservation",
        DatasetName = e.IsDemo ? $"{e.Name} (demonstração)" : e.Name,
        Institution = e.Vessel
    };

    private static Dictionary<string, string[]> Validate(object request)
    {
        var results = new List<ValidationResult>();
        Validator.TryValidateObject(request, new ValidationContext(request), results, validateAllProperties: true);
        return results
            .SelectMany(r => r.MemberNames.Select(m => (Member: char.ToLowerInvariant(m[0]) + m[1..], r.ErrorMessage)))
            .GroupBy(x => x.Member)
            .ToDictionary(g => g.Key, g => g.Select(x => x.ErrorMessage ?? "Valor inválido.").ToArray());
    }
}
