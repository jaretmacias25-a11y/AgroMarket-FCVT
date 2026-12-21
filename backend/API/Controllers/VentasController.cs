using Api.Comun;
using Aplicacion.Comun.CQRS;
using Aplicacion.Ventas.ActualizarVenta;
using Aplicacion.Ventas.CambiarEstadoVenta;
using Aplicacion.Ventas.ObtenerVenta;
using Aplicacion.Ventas.ObtenerVentas;
using Aplicacion.Ventas.RegistrarVenta;
using Dominio.Entidades.Ventas;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Api.Controllers;

/// <summary>CU-05 Gestionar ventas (admin) / CU-02 y CU-10 del vendedor.</summary>
[ApiController]
[Route("api/ventas")]
[Authorize]
public sealed class VentasController : ControllerBase
{
    [HttpPost]
    public async Task<IResult> Registrar(
        RegistrarVentaCommand command,
        ICommandHandler<RegistrarVentaCommand, Guid> handler,
        CancellationToken cancellationToken
    )
    {
        // El usuario que registra la venta es siempre el de la sesion; solo el administrador puede fijar otra fecha.
        var esAdministrador = User.IsInRole(Roles.Administrador);
        var result = await handler.Handle(command with
        {
            UsuarioId = User.ObtenerUsuarioId(),
            Fecha = esAdministrador ? command.Fecha : null,
            FechaVencimientoCredito = esAdministrador ? command.FechaVencimientoCredito : null,
        }, cancellationToken);

        return result.EsExitoso
            ? Results.Created($"/api/ventas/{result.Valor}", new { Id = result.Valor })
            : result.ARespuestaError();
    }

    [HttpGet]
    public async Task<IResult> ObtenerTodas([FromQuery] Guid? usuarioId, [FromQuery] bool incluirCanceladas, IQueryHandler<ObtenerVentasQuery, IReadOnlyCollection<VentaDto>> handler, CancellationToken cancellationToken)
    {
        var result = await handler.Handle(new ObtenerVentasQuery(usuarioId, incluirCanceladas), cancellationToken);
        return result.EsExitoso ? Results.Ok(result.Valor) : result.ARespuestaError();
    }

    [HttpGet("{id:guid}")]
    public async Task<IResult> ObtenerPorId(Guid id, IQueryHandler<ObtenerVentaQuery, VentaDto> handler, CancellationToken cancellationToken)
    {
        var result = await handler.Handle(new ObtenerVentaQuery(id), cancellationToken);
        return result.EsExitoso ? Results.Ok(result.Valor) : result.ARespuestaError();
    }

    [HttpPut("{id:guid}")]
    public async Task<IResult> Actualizar(Guid id, ActualizarVentaCommand command, ICommandHandler<ActualizarVentaCommand> handler, CancellationToken cancellationToken)
    {
        var esAdministrador = User.IsInRole(Roles.Administrador);
        var result = await handler.Handle(command with { Id = id, Fecha = esAdministrador ? command.Fecha : null, UsuarioId = User.ObtenerUsuarioId() }, cancellationToken);
        return result.EsExitoso ? Results.NoContent() : result.ARespuestaError();
    }

    [Authorize(Roles = Roles.Administrador)]
    [HttpPatch("{id:guid}/estado")]
    public async Task<IResult> CambiarEstado(Guid id, CambiarEstadoVentaCommand command, ICommandHandler<CambiarEstadoVentaCommand> handler, CancellationToken cancellationToken)
    {
        var result = await handler.Handle(command with { Id = id, UsuarioId = User.ObtenerUsuarioId() }, cancellationToken);
        return result.EsExitoso ? Results.NoContent() : result.ARespuestaError();
    }

    /// <summary>Las ventas no se borran: se cancelan devolviendo el stock.</summary>
    [Authorize(Roles = Roles.Administrador)]
    [HttpDelete("{id:guid}")]
    public async Task<IResult> Eliminar(Guid id, ICommandHandler<CambiarEstadoVentaCommand> handler, CancellationToken cancellationToken)
    {
        var result = await handler.Handle(new CambiarEstadoVentaCommand(id, EstadoVenta.Cancelada, User.ObtenerUsuarioId()), cancellationToken);
        return result.EsExitoso ? Results.NoContent() : result.ARespuestaError();
    }
}
