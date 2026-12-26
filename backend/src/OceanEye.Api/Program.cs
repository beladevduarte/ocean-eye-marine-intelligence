using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using OceanEye.Api.Data;
using OceanEye.Api.Features.Acoustics;
using OceanEye.Api.Features.Alerts;
using OceanEye.Api.Features.Catalog;
using OceanEye.Api.Features.Expeditions;
using OceanEye.Api.Features.Oceanography;
using OceanEye.Api.Integrations.Erddap;
using OceanEye.Api.Features.Ingestion;
using OceanEye.Api.Features.Insights;
using OceanEye.Api.Features.Occurrences;
using OceanEye.Api.Integrations.Obis;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

var storage = builder.Configuration["Storage:Provider"] ?? "Postgres";
builder.Services.AddDbContext<OceanEyeDbContext>(options =>
{
    if (storage.Equals("InMemory", StringComparison.OrdinalIgnoreCase))
        options.UseInMemoryDatabase(builder.Configuration["Storage:DatabaseName"] ?? "oceaneye");
    else
        options.UseNpgsql(builder.Configuration.GetConnectionString("OceanEye"), npgsql => npgsql.UseNetTopologySuite());
});

builder.Services.Configure<ObisOptions>(builder.Configuration.GetSection(ObisOptions.Section));
builder.Services
    .AddHttpClient<IObisClient, ObisClient>((sp, http) =>
    {
        var baseUrl = builder.Configuration[$"{ObisOptions.Section}:BaseUrl"] ?? new ObisOptions().BaseUrl;
        http.BaseAddress = new Uri(baseUrl);
        http.DefaultRequestHeaders.UserAgent.ParseAdd("OceanEye/1.0 (+https://github.com)");
    })
    .AddStandardResilienceHandler(o =>
    {
        o.AttemptTimeout.Timeout = TimeSpan.FromSeconds(30);
        o.TotalRequestTimeout.Timeout = TimeSpan.FromSeconds(90);
        o.CircuitBreaker.SamplingDuration = TimeSpan.FromSeconds(60);
    });

builder.Services.AddSingleton<IngestionLog>();
builder.Services.AddScoped<ObisIngestionService>();
builder.Services.AddHostedService<StartupIngestionWorker>();

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddMemoryCache();
builder.Services
    .AddHttpClient<ISeaTemperatureSource, ErddapClient>(http =>
    {
        http.BaseAddress = new Uri(builder.Configuration["Erddap:BaseUrl"] ?? "https://coastwatch.noaa.gov/erddap/");
        http.DefaultRequestHeaders.UserAgent.ParseAdd("OceanEye/1.0");
    })
    .AddStandardResilienceHandler(o =>
    {
        o.AttemptTimeout.Timeout = TimeSpan.FromSeconds(20);
        o.TotalRequestTimeout.Timeout = TimeSpan.FromSeconds(45);
        o.CircuitBreaker.SamplingDuration = TimeSpan.FromSeconds(40);
    });

builder.Services
    .AddHttpClient<IAcousticAnalyzer, AcousticClient>(http =>
    {
        http.BaseAddress = new Uri(builder.Configuration["Acoustics:BaseUrl"] ?? "http://localhost:8000/");
        http.Timeout = TimeSpan.FromSeconds(60);
    });

builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(
        System.Text.Json.JsonNamingPolicy.CamelCase, allowIntegerValues: false)));

builder.Services.AddCors(o => o.AddDefaultPolicy(policy => policy
    .WithOrigins(builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [])
    .AllowAnyHeader()
    .AllowAnyMethod()));

builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();
builder.Services.AddHealthChecks().AddDbContextCheck<OceanEyeDbContext>("banco");

// Cada análise acústica ocupa CPU e até 25 MB. O teto vale para a API inteira, não por pessoa.
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddConcurrencyLimiter(AcousticEndpoints.LimiterPolicy, limiter =>
    {
        limiter.PermitLimit = 2;
        limiter.QueueLimit = 4;
        limiter.QueueProcessingOrder = QueueProcessingOrder.OldestFirst;
    });
});

var app = builder.Build();

await DatabaseInitializer.InitializeAsync(app.Services);
if (app.Configuration.GetValue("Demo:SeedExpeditions", true))
{
    await using var scope = app.Services.CreateAsyncScope();
    await DemoExpeditions.SeedAsync(
        scope.ServiceProvider.GetRequiredService<OceanEyeDbContext>(), TimeProvider.System, CancellationToken.None);
}

app.UseExceptionHandler();
app.UseCors();
app.UseRateLimiter();

app.MapOpenApi();
app.MapScalarApiReference("/docs", o => o.WithTitle("Ocean Eye API"));
// live: o processo responde. health: além disso, o banco responde.
app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/health");

var api = app.MapGroup("/api/v1");
api.MapSpeciesEndpoints();
api.MapOccurrenceEndpoints();
api.MapInsightEndpoints();
api.MapIngestionEndpoints();
api.MapOceanographyEndpoints();
api.MapExpeditionEndpoints();
api.MapAlertEndpoints();
api.MapAcousticEndpoints();

app.Run();

public partial class Program;
