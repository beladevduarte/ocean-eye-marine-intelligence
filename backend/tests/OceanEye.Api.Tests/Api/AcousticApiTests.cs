using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using OceanEye.Api.Features.Acoustics;

namespace OceanEye.Api.Tests.Api;

public class AcousticApiTests : IClassFixture<OceanEyeApiFactory>
{
    private readonly OceanEyeApiFactory _factory;
    private readonly HttpClient _client;

    public AcousticApiTests(OceanEyeApiFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    private static MultipartFormDataContent Upload(string name, byte[] bytes)
    {
        var content = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("audio/wav");
        content.Add(file, "file", name);
        return content;
    }

    [Fact]
    public async Task Forwards_the_wav_and_returns_the_service_json()
    {
        _factory.Acoustics.Next = new(HttpStatusCode.OK, """{"detections":[{"band":"humpback"}],"experimental":true}""");

        var response = await _client.PostAsync("/api/v1/acoustics/analyze", Upload("canto.wav", new byte[1234]));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal("humpback", body.RootElement.GetProperty("detections")[0].GetProperty("band").GetString());
        Assert.Equal("canto.wav", _factory.Acoustics.ReceivedName);
        Assert.Equal(1234, _factory.Acoustics.ReceivedBytes);
    }

    [Fact]
    public async Task Rejects_files_that_are_not_wav()
    {
        var response = await _client.PostAsync("/api/v1/acoustics/analyze", Upload("musica.mp3", new byte[10]));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Explains_when_the_python_service_is_down()
    {
        _factory.Acoustics.Next = null;

        var response = await _client.PostAsync("/api/v1/acoustics/analyze", Upload("canto.wav", new byte[10]));

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Contains("não está rodando", await response.Content.ReadAsStringAsync());
        _factory.Acoustics.Next = new(HttpStatusCode.OK, "{}");
    }

    [Fact]
    public async Task Passes_on_the_reason_an_audio_was_refused()
    {
        _factory.Acoustics.Next = new(HttpStatusCode.UnprocessableEntity, """{"detail":"O arquivo não é um WAV válido."}""");

        var response = await _client.PostAsync("/api/v1/acoustics/analyze", Upload("x.wav", new byte[10]));

        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        Assert.Contains("não é um WAV válido", await response.Content.ReadAsStringAsync());
        _factory.Acoustics.Next = new(HttpStatusCode.OK, "{}");
    }

    [Theory]
    [InlineData("""{"detail":"Curto demais."}""", "Curto demais.")]
    [InlineData("""{"detail":[{"msg":"x"}]}""", "O arquivo não pôde ser analisado.")]
    [InlineData("não é json", "O arquivo não pôde ser analisado.")]
    public void Extracts_fastapi_detail(string body, string expected) =>
        Assert.Equal(expected, AcousticEndpoints.ExtractDetail(body));
}
