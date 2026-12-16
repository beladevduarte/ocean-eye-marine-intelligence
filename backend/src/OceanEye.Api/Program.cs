using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using OceanEye.Api.Data;
using OceanEye.Api.Features.Catalog;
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

builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(System.Text.Json.JsonNamingPolicy.CamelCase)));

builder.Services.AddCors(o => o.AddDefaultPolicy(policy => policy
    .WithOrigins(builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [])
    .AllowAnyHeader()
    .AllowAnyMethod()));

builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();
builder.Services.AddHealthChecks();

var app = builder.Build();

await DatabaseInitializer.InitializeAsync(app.Services);

app.UseExceptionHandler();
app.UseCors();

app.MapOpenApi();
app.MapScalarApiReference("/docs", o => o.WithTitle("Ocean Eye API"));
app.MapHealthChecks("/health");

var api = app.MapGroup("/api/v1");
api.MapSpeciesEndpoints();
api.MapOccurrenceEndpoints();
api.MapInsightEndpoints();
api.MapIngestionEndpoints();

app.Run();

public partial class Program;
