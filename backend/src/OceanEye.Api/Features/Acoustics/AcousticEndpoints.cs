namespace OceanEye.Api.Features.Acoustics;

public static class AcousticEndpoints
{
    public const string LimiterPolicy = "acustica";
    public const long MaxBytes = 25 * 1024 * 1024;

    public static RouteGroupBuilder MapAcousticEndpoints(this RouteGroupBuilder api)
    {
        api.MapPost("/acoustics/analyze", AnalyzeAsync)
            .WithTags("Acústica")
            .WithSummary("Espectrograma e detecção experimental de vocalizações em um arquivo WAV")
            .DisableAntiforgery()
            .RequireRateLimiting(LimiterPolicy)
            .Accepts<IFormFile>("multipart/form-data");

        return api;
    }

    private static async Task<IResult> AnalyzeAsync(IFormFile? file, IAcousticAnalyzer analyzer, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["file"] = ["Envie um arquivo .wav."] });

        if (!file.FileName.EndsWith(".wav", StringComparison.OrdinalIgnoreCase))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["file"] = ["Só arquivos .wav são aceitos."] });

        if (file.Length > MaxBytes)
            return Results.Problem("Arquivo maior que 25 MB.", statusCode: StatusCodes.Status413PayloadTooLarge);

        await using var stream = file.OpenReadStream();
        var response = await analyzer.AnalyzeAsync(stream, Path.GetFileName(file.FileName), ct);

        if (response is null)
            return Results.Problem(
                "O serviço de acústica não está rodando. Suba-o com docker compose ou uvicorn (veja data-science/acoustic-monitoring).",
                title: "Serviço de acústica indisponível",
                statusCode: StatusCodes.Status503ServiceUnavailable);

        if ((int)response.Status == StatusCodes.Status422UnprocessableEntity)
            return Results.Problem(ExtractDetail(response.Body), title: "Áudio não reconhecido",
                statusCode: StatusCodes.Status422UnprocessableEntity);

        if ((int)response.Status >= 400)
            return Results.Problem("O serviço de acústica falhou ao analisar o arquivo.", statusCode: StatusCodes.Status502BadGateway);

        return Results.Content(response.Body, "application/json");
    }

    /// <summary>FastAPI devolve <c>{"detail": "..."}</c>; mostramos só a frase.</summary>
    internal static string ExtractDetail(string body)
    {
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(body);
            if (doc.RootElement.TryGetProperty("detail", out var detail) && detail.ValueKind == System.Text.Json.JsonValueKind.String)
                return detail.GetString()!;
        }
        catch (System.Text.Json.JsonException)
        {
        }
        return "O arquivo não pôde ser analisado.";
    }
}
