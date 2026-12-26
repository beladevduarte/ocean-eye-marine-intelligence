using System.Net;
using System.Net.Http.Json;
using OceanEye.Api.Domain;
using OceanEye.Api.Features.Alerts;
using OceanEye.Api.Features.Catalog;
using OceanEye.Api.Features.Expeditions;
using OceanEye.Api.Features.Oceanography;
using OceanEye.Api.Features.Occurrences;

namespace OceanEye.Api.Tests.Api;

public class ExpeditionApiTests(OceanEyeApiFactory factory) : IClassFixture<OceanEyeApiFactory>
{
    private readonly HttpClient _client = factory.CreateClient();
    private static readonly System.Text.Json.JsonSerializerOptions Json = OceanEyeApiFactory.Json;

    private async Task<int> SpeciesId(string scientificName) =>
        (await _client.GetFromJsonAsync<List<SpeciesSummaryDto>>("/api/v1/species", Json))!
        .Single(s => s.ScientificName == scientificName).Id;

    private async Task<int> CreateExpedition(DateOnly start)
    {
        var response = await _client.PostAsJsonAsync("/api/v1/expeditions",
            new CreateExpeditionRequest("Monitoramento de teste", "Barco Teste", "Ilhabela, SP", "Contar golfinhos.", start, null,
                ["CTD", " ", "CTD", "Hidrofone"]), Json);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<IdResponse>(Json))!.Id;
    }

    private record IdResponse(int Id);

    [Fact]
    public async Task Expedition_starting_today_is_active_and_cleans_equipment_list()
    {
        var id = await CreateExpedition(DateOnly.FromDateTime(DateTime.UtcNow));

        var detail = await _client.GetFromJsonAsync<ExpeditionDetailDto>($"/api/v1/expeditions/{id}", Json);

        Assert.Equal(ExpeditionStatus.Active, detail!.Expedition.Status);
        Assert.Equal(["CTD", "Hidrofone"], detail.Expedition.Equipment);
        Assert.False(detail.Expedition.IsDemo);
    }

    [Fact]
    public async Task Future_expedition_is_planned()
    {
        var id = await CreateExpedition(DateOnly.FromDateTime(DateTime.UtcNow).AddDays(10));

        var detail = await _client.GetFromJsonAsync<ExpeditionDetailDto>($"/api/v1/expeditions/{id}", Json);

        Assert.Equal(ExpeditionStatus.Planned, detail!.Expedition.Status);
    }

    [Fact]
    public async Task Observation_is_logged_and_shows_up_on_the_map_as_expedition_record()
    {
        var id = await CreateExpedition(DateOnly.FromDateTime(DateTime.UtcNow));
        var toninha = await SpeciesId("Pontoporia blainvillei");

        var response = await _client.PostAsJsonAsync($"/api/v1/expeditions/{id}/observations",
            new CreateObservationRequest(toninha, DateTimeOffset.UtcNow.AddHours(-1), -23.80, -45.35, 3,
                "Deslocamento", "Perto da costa", "AB", 23.4), Json);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var detail = await _client.GetFromJsonAsync<ExpeditionDetailDto>($"/api/v1/expeditions/{id}", Json);
        var obs = Assert.Single(detail!.Observations);
        Assert.Equal((-23.80, -45.35, 3), (obs.Latitude, obs.Longitude, obs.Individuals));
        Assert.Equal(1, detail.Expedition.SpeciesObserved);

        var onMap = await _client.GetFromJsonAsync<List<OccurrenceDto>>(
            $"/api/v1/occurrences?source=expedition&speciesId={toninha}", Json);
        var record = Assert.Single(onMap!);
        Assert.Equal(OccurrenceSource.Expedition, record.Source);
        Assert.Equal("Monitoramento de teste", record.DatasetName);
    }

    [Fact]
    public async Task Invalid_observation_returns_every_problem_at_once()
    {
        var id = await CreateExpedition(DateOnly.FromDateTime(DateTime.UtcNow));

        var response = await _client.PostAsJsonAsync($"/api/v1/expeditions/{id}/observations",
            new CreateObservationRequest(99999, DateTimeOffset.UtcNow.AddDays(2), -95, 10, 0, null, null, "", 60), Json);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        foreach (var field in new[] { "location", "individuals", "observer", "observedAt", "waterTemperatureC", "speciesId" })
            Assert.Contains(field, body);
    }

    [Fact]
    public async Task Completed_expedition_rejects_new_observations()
    {
        var id = await CreateExpedition(DateOnly.FromDateTime(DateTime.UtcNow));
        var close = await _client.PatchAsJsonAsync($"/api/v1/expeditions/{id}/status", new UpdateStatusRequest(ExpeditionStatus.Completed), Json);
        Assert.Equal(HttpStatusCode.NoContent, close.StatusCode);

        var orca = await SpeciesId("Orcinus orca");
        var response = await _client.PostAsJsonAsync($"/api/v1/expeditions/{id}/observations",
            new CreateObservationRequest(orca, DateTimeOffset.UtcNow, -24, -45, 1, null, null, "AB", null), Json);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var detail = await _client.GetFromJsonAsync<ExpeditionDetailDto>($"/api/v1/expeditions/{id}", Json);
        Assert.NotNull(detail!.Expedition.EndDate);
    }

    [Fact]
    public async Task Field_record_sent_twice_is_saved_once()
    {
        var id = await CreateExpedition(DateOnly.FromDateTime(DateTime.UtcNow));
        var boto = await SpeciesId("Sotalia guianensis");
        var record = new CreateObservationRequest(boto, DateTimeOffset.UtcNow.AddMinutes(-30), -23.1, -44.2, 2,
            "Alimentação", null, "AB", null, "Binóculo 7x50", Guid.NewGuid());

        var first = await _client.PostAsJsonAsync($"/api/v1/expeditions/{id}/observations", record, Json);
        var again = await _client.PostAsJsonAsync($"/api/v1/expeditions/{id}/observations", record, Json);

        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        Assert.Equal((await first.Content.ReadFromJsonAsync<IdResponse>(Json))!.Id, (await again.Content.ReadFromJsonAsync<IdResponse>(Json))!.Id);

        var detail = await _client.GetFromJsonAsync<ExpeditionDetailDto>($"/api/v1/expeditions/{id}", Json);
        var saved = Assert.Single(detail!.Observations);
        Assert.Equal("Binóculo 7x50", saved.Equipment);
        Assert.Equal(record.ClientId, saved.ClientId);
        Assert.Single((await _client.GetFromJsonAsync<List<OccurrenceDto>>($"/api/v1/occurrences?source=expedition&speciesId={boto}", Json))!,
            o => o.DatasetName == "Monitoramento de teste");
    }

    [Fact]
    public async Task Field_record_cannot_be_moved_to_another_expedition()
    {
        var first = await CreateExpedition(DateOnly.FromDateTime(DateTime.UtcNow));
        var second = await CreateExpedition(DateOnly.FromDateTime(DateTime.UtcNow));
        var orca = await SpeciesId("Orcinus orca");
        var record = new CreateObservationRequest(orca, DateTimeOffset.UtcNow, -24, -45, 1, null, null, "AB", null, null, Guid.NewGuid());

        await _client.PostAsJsonAsync($"/api/v1/expeditions/{first}/observations", record, Json);
        var moved = await _client.PostAsJsonAsync($"/api/v1/expeditions/{second}/observations", record, Json);

        Assert.Equal(HttpStatusCode.Conflict, moved.StatusCode);
    }

    [Fact]
    public async Task Closed_expedition_still_accepts_field_records_made_before_it_closed()
    {
        var id = await CreateExpedition(DateOnly.FromDateTime(DateTime.UtcNow));
        await _client.PatchAsJsonAsync($"/api/v1/expeditions/{id}/status", new UpdateStatusRequest(ExpeditionStatus.Completed), Json);
        var orca = await SpeciesId("Orcinus orca");

        var queued = await _client.PostAsJsonAsync($"/api/v1/expeditions/{id}/observations",
            new CreateObservationRequest(orca, DateTimeOffset.UtcNow.AddMinutes(-10), -24, -45, 1, null, null, "AB", null, null, Guid.NewGuid()), Json);

        Assert.Equal(HttpStatusCode.Created, queued.StatusCode);
    }

    [Fact]
    public void Only_field_records_from_inside_the_expedition_dates_get_past_a_closed_expedition()
    {
        var expedition = new Expedition
        {
            Name = "M", Vessel = "B", Objective = "O", Region = "R", Status = ExpeditionStatus.Completed,
            StartDate = new DateOnly(2026, 12, 1), EndDate = new DateOnly(2026, 12, 10)
        };
        CreateObservationRequest At(DateTimeOffset when, Guid? clientId) => new(1, when, 0, 0, 1, null, null, "AB", null, null, clientId);

        Assert.True(ExpeditionEndpoints.RecordedBeforeClosing(At(new(2026, 12, 9, 15, 0, 0, TimeSpan.Zero), Guid.NewGuid()), expedition));
        Assert.False(ExpeditionEndpoints.RecordedBeforeClosing(At(new(2026, 12, 11, 15, 0, 0, TimeSpan.Zero), Guid.NewGuid()), expedition));
        Assert.False(ExpeditionEndpoints.RecordedBeforeClosing(At(new(2026, 11, 30, 15, 0, 0, TimeSpan.Zero), Guid.NewGuid()), expedition));
        Assert.False(ExpeditionEndpoints.RecordedBeforeClosing(At(new(2026, 12, 9, 15, 0, 0, TimeSpan.Zero), null), expedition));
        // 22h do último dia no Brasil já é dia 11 em UTC, e mesmo assim é da missão.
        Assert.True(ExpeditionEndpoints.RecordedBeforeClosing(
            At(new(2026, 12, 11, 1, 0, 0, TimeSpan.Zero), Guid.NewGuid()) with { Longitude = -45 }, expedition));
    }

    [Fact]
    public async Task Expedition_with_end_before_start_is_rejected()
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var response = await _client.PostAsJsonAsync("/api/v1/expeditions",
            new CreateExpeditionRequest("Missão", "Barco", "Região", "Objetivo da missão", today, today.AddDays(-1), null), Json);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Unknown_status_is_rejected_and_the_list_keeps_working()
    {
        var id = await CreateExpedition(DateOnly.FromDateTime(DateTime.UtcNow));

        foreach (var body in new[] { """{"status":99}""", """{"status":"voando"}""", "{}" })
        {
            using var content = new StringContent(body, System.Text.Encoding.UTF8, "application/json");
            var response = await _client.PatchAsync($"/api/v1/expeditions/{id}/status", content);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }

        Assert.Equal(HttpStatusCode.OK, (await _client.GetAsync("/api/v1/expeditions")).StatusCode);
    }

    [Fact]
    public async Task Long_text_is_a_validation_error_not_a_server_error()
    {
        var id = await CreateExpedition(DateOnly.FromDateTime(DateTime.UtcNow));
        var orca = await SpeciesId("Orcinus orca");

        var response = await _client.PostAsJsonAsync($"/api/v1/expeditions/{id}/observations",
            new CreateObservationRequest(orca, DateTimeOffset.UtcNow, -24, -45, 1,
                new string('c', 201), new string('n', 2001), "AB", null, null, Guid.NewGuid()), Json);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("behavior", body);
        Assert.Contains("notes", body);
    }

    [Fact]
    public async Task Observation_time_is_stored_in_utc()
    {
        var id = await CreateExpedition(DateOnly.FromDateTime(DateTime.UtcNow));
        var orca = await SpeciesId("Orcinus orca");
        var local = DateTimeOffset.UtcNow.AddMinutes(-5).ToOffset(TimeSpan.FromHours(-3));

        var response = await _client.PostAsJsonAsync($"/api/v1/expeditions/{id}/observations",
            new CreateObservationRequest(orca, local, -24, -45, 1, null, null, "AB", null), Json);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var detail = await _client.GetFromJsonAsync<ExpeditionDetailDto>($"/api/v1/expeditions/{id}", Json);
        var saved = Assert.Single(detail!.Observations);
        Assert.Equal(TimeSpan.Zero, saved.ObservedAt.Offset);
        Assert.Equal(local.UtcDateTime, saved.ObservedAt.UtcDateTime);
    }

    [Fact]
    public async Task Stations_combine_real_temperature_with_labeled_simulated_telemetry()
    {
        var stations = await _client.GetFromJsonAsync<List<StationSnapshotDto>>("/api/v1/oceanography/stations", Json);

        Assert.Equal(Stations.All.Count, stations!.Count);
        var abrolhos = stations.Single(s => s.Id == "abrolhos");
        Assert.Equal("measured", abrolhos.SeaSurfaceTemperature!.Origin);
        Assert.All(abrolhos.Telemetry, t => Assert.Equal("simulated", t.Origin));
    }

    [Fact]
    public async Task Telemetry_series_validates_metric_and_station()
    {
        var ok = await _client.GetFromJsonAsync<TelemetrySeriesDto>("/api/v1/oceanography/stations/arraial/telemetry?metric=dissolvedOxygen&hours=24", Json);
        Assert.Equal(24, ok!.Points.Count);
        Assert.Equal("simulated", ok.Origin);

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.GetAsync("/api/v1/oceanography/stations/arraial/telemetry?metric=ph")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync("/api/v1/oceanography/stations/atlantida/sst")).StatusCode);
    }
}

public class DemoSeedTests(DemoApiFactory factory) : IClassFixture<DemoApiFactory>
{
    private readonly HttpClient _client = factory.CreateClient();

    [Fact]
    public async Task Demo_expeditions_are_seeded_flagged_and_feed_alerts()
    {
        var list = await _client.GetFromJsonAsync<List<ExpeditionSummaryDto>>("/api/v1/expeditions", OceanEyeApiFactory.Json);

        Assert.Equal(3, list!.Count);
        Assert.All(list, e => Assert.True(e.IsDemo));
        Assert.Equal(ExpeditionStatus.Active, list[0].Status);

        // A manta (EN) avistada no cruzeiro ativo gera alerta crítico, marcado como demonstração.
        var alerts = await _client.GetFromJsonAsync<List<Alert>>("/api/v1/alerts", OceanEyeApiFactory.Json);
        Assert.Contains(alerts!, a => a.Category == "Espécie ameaçada" && a.Severity == AlertSeverity.Critical && a.Origin == "demo");
    }
}

public class ApiKeyTests(SecuredApiFactory factory) : IClassFixture<SecuredApiFactory>
{
    [Fact]
    public async Task Write_routes_require_the_configured_key_but_reads_stay_open()
    {
        var client = factory.CreateClient();
        var request = new CreateExpeditionRequest("Missão", "Barco", "Região", "Objetivo da missão",
            DateOnly.FromDateTime(DateTime.UtcNow), null, null);

        var denied = await client.PostAsJsonAsync("/api/v1/expeditions", request, OceanEyeApiFactory.Json);
        Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/expeditions")).StatusCode);

        client.DefaultRequestHeaders.Add(ApiKeyFilter.Header, SecuredApiFactory.Key);
        var allowed = await client.PostAsJsonAsync("/api/v1/expeditions", request, OceanEyeApiFactory.Json);
        Assert.Equal(HttpStatusCode.Created, allowed.StatusCode);
    }

    [Fact]
    public async Task Ingestion_also_requires_the_key()
    {
        var client = factory.CreateClient();

        var denied = await client.PostAsJsonAsync("/api/v1/ingestion/obis", new { speciesIds = new[] { 1 } });

        Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);
    }
}
