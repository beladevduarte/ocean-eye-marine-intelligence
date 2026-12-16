using System.Net;
using System.Net.Http.Headers;

namespace OceanEye.Api.Features.Acoustics;

/// <summary>Resposta do serviço Python repassada sem reinterpretar o JSON.</summary>
public sealed record AcousticResponse(HttpStatusCode Status, string Body);

public interface IAcousticAnalyzer
{
    Task<AcousticResponse?> AnalyzeAsync(Stream audio, string fileName, CancellationToken ct);
}

/// <summary>Cliente do serviço de acústica (data-science/acoustic-monitoring).</summary>
public sealed class AcousticClient(HttpClient http, ILogger<AcousticClient> logger) : IAcousticAnalyzer
{
    /// <returns><c>null</c> quando o serviço não está no ar.</returns>
    public async Task<AcousticResponse?> AnalyzeAsync(Stream audio, string fileName, CancellationToken ct)
    {
        using var content = new MultipartFormDataContent();
        var file = new StreamContent(audio);
        file.Headers.ContentType = new MediaTypeHeaderValue("audio/wav");
        content.Add(file, "file", fileName);

        try
        {
            using var response = await http.PostAsync("analyze", content, ct);
            return new AcousticResponse(response.StatusCode, await response.Content.ReadAsStringAsync(ct));
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            logger.LogWarning(e, "Serviço de acústica indisponível em {Url}", http.BaseAddress);
            return null;
        }
    }
}
