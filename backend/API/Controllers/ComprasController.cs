using Api.Comun;
using Aplicacion.Comun.CQRS;
using Aplicacion.Compras.ActualizarCompra;
using Aplicacion.Compras.CambiarEstadoCompra;
using Aplicacion.Compras.EliminarCompra;
using Aplicacion.Compras.ObtenerCompra;
using Aplicacion.Compras.ObtenerCompras;
using Aplicacion.Compras.RegistrarCompra;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Api.Controllers;

/// <summary>CU-06 Gestionar compras y CU-07 Cambiar estado de compra.</summary>
[ApiController]
[Route("api/compras")]
[Authorize]
public sealed class ComprasController : ControllerBase
{
    [HttpPost]
    public async Task<IResult> Registrar(
        RegistrarCompraCommand command,
        ICommandHandler<RegistrarCompraCommand, Guid> handler,
        CancellationToken cancellationToken
    )
    {
        var result = await handler.Handle(command, cancellationToken);
        return result.EsExitoso
            ? Results.Created($"/api/compras/{result.Valor}", new { Id = result.Valor })
            : result.ARespuestaError();
    }

    [HttpGet]
    public async Task<IResult> ObtenerTodas([FromQuery] Guid? proveedorId, [FromQuery] bool? incluirCanceladas, IQueryHandler<ObtenerComprasQuery, IReadOnlyCollection<CompraDto>> handler, CancellationToken cancellationToken)
    {
        var result = await handler.Handle(new ObtenerComprasQuery(proveedorId, incluirCanceladas ?? true), cancellationToken);
        return result.EsExitoso ? Results.Ok(result.Valor) : result.ARespuestaError();
    }

    [HttpGet("{id:guid}")]
    public async Task<IResult> ObtenerPorId(Guid id, IQueryHandler<ObtenerCompraQuery, CompraDto> handler, CancellationToken cancellationToken)
    {
        var result = await handler.Handle(new ObtenerCompraQuery(id), cancellationToken);
        return result.EsExitoso ? Results.Ok(result.Valor) : result.ARespuestaError();
    }

    [Authorize(Roles = Roles.Administrador)]
    [HttpPut("{id:guid}")]
    public async Task<IResult> Actualizar(Guid id, ActualizarCompraCommand command, ICommandHandler<ActualizarCompraCommand> handler, CancellationToken cancellationToken)
    {
        var result = await handler.Handle(command with { Id = id }, cancellationToken);
        return result.EsExitoso ? Results.NoContent() : result.ARespuestaError();
    }

    [HttpPatch("{id:guid}/estado")]
    public async Task<IResult> CambiarEstado(Guid id, CambiarEstadoCompraCommand command, ICommandHandler<CambiarEstadoCompraCommand> handler, CancellationToken cancellationToken)
    {
        var result = await handler.Handle(command with { Id = id, UsuarioId = User.ObtenerUsuarioId() }, cancellationToken);
        return result.EsExitoso ? Results.NoContent() : result.ARespuestaError();
    }

    [Authorize(Roles = Roles.Administrador)]
    [HttpDelete("{id:guid}")]
    public async Task<IResult> Eliminar(Guid id, ICommandHandler<EliminarCompraCommand> handler, CancellationToken cancellationToken)
    {
        var result = await handler.Handle(new EliminarCompraCommand(id), cancellationToken);
        return result.EsExitoso ? Results.NoContent() : result.ARespuestaError();
    }
}
