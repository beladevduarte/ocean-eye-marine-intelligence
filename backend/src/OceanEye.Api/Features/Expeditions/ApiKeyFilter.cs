using System.Security.Cryptography;
using System.Text;

namespace OceanEye.Api.Features.Expeditions;

/// <summary>
/// Protege as rotas de escrita quando <c>Security:ApiKey</c> está configurada (produção).
/// Sem chave configurada, a escrita fica aberta para facilitar o desenvolvimento local.
/// </summary>
public class ApiKeyFilter(IConfiguration configuration) : IEndpointFilter
{
    public const string Header = "X-Api-Key";

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var expected = configuration["Security:ApiKey"];
        if (string.IsNullOrEmpty(expected)) return await next(context);

        var provided = context.HttpContext.Request.Headers[Header].ToString();
        var ok = provided.Length > 0 && CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(provided), Encoding.UTF8.GetBytes(expected));

        return ok ? await next(context) : Results.Problem("Chave de API ausente ou inválida.", statusCode: StatusCodes.Status401Unauthorized);
    }
}
