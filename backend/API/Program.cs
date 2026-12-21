using System.Text;
using System.Text.Json.Serialization;
using Aplicacion;
using Infraestructura;
using Infraestructura.Persistencia;
using Infraestructura.Seguridad;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();

builder.Services
    .AddControllers()
    .AddJsonOptions(opciones => opciones.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AgregarAplicacion();
builder.Services.AgregarInfraestructura(builder.Configuration);

// Politica de credito del negocio: plazo en dias y deuda maxima por cliente (0 = sin limite)
builder.Services.AddSingleton((builder.Configuration.GetSection(Aplicacion.Creditos.PoliticaCredito.Seccion).Get<Aplicacion.Creditos.PoliticaCredito>() ?? new Aplicacion.Creditos.PoliticaCredito()).Normalizada());

// Autenticacion con JWT: el frontend envia el token en la cabecera Authorization: Bearer <token>.
var opcionesJwt = builder.Configuration.GetSection(OpcionesJwt.Seccion).Get<OpcionesJwt>() ?? new OpcionesJwt();
if (opcionesJwt.Clave.Length < 32)
{
    throw new InvalidOperationException("Configure Jwt:Clave con al menos 32 caracteres (variable de entorno Jwt__Clave).");
}

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(opciones =>
    {
        opciones.MapInboundClaims = false;
        opciones.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = opcionesJwt.Emisor,
            ValidateAudience = true,
            ValidAudience = opcionesJwt.Audiencia,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(opcionesJwt.Clave)),
            ValidateLifetime = true,
            RoleClaimType = System.Security.Claims.ClaimTypes.Role,
            NameClaimType = "name",
        };
    });
builder.Services.AddAuthorization();

// CORS para el frontend (Vite en desarrollo). Los origenes se configuran en Cors:Origenes.
const string PoliticaFrontend = "frontend";
var origenes = builder.Configuration.GetSection("Cors:Origenes").Get<string[]>() ?? ["http://localhost:5173"];
builder.Services.AddCors(opciones => opciones.AddPolicy(PoliticaFrontend, politica =>
    politica.WithOrigins(origenes).AllowAnyHeader().AllowAnyMethod()));

// Detrás de un proxy (Vercel, Render) la API recibe HTTP; se respeta el esquema original (HTTPS) del cliente.
builder.Services.Configure<ForwardedHeadersOptions>(opciones =>
{
    opciones.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    opciones.KnownIPNetworks.Clear();
    opciones.KnownProxies.Clear();
});

var app = builder.Build();

app.UseForwardedHeaders();
app.UseExceptionHandler();
app.MapDefaultEndpoints();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

if (builder.Configuration.GetValue("BaseDatos:InicializarAlArrancar", true))
{
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<InicializadorBaseDatos>().InicializarAsync();
}

app.UseCors(PoliticaFrontend);

// Ruta simple para comprobar que la API está en línea (no requiere sesión).
app.MapGet("/api/estado", () => Results.Ok(new { estado = "ok", servicio = "AgroMarket FCVT API" }));
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

app.Run();

public partial class Program;
