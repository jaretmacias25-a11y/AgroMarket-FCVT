using Aplicacion.Comun.CQRS;
using Aplicacion.Comun.Resultados;
using Aplicacion.Productos.CrearProducto;
using Aplicacion.Productos.ActualizarProducto;
using Aplicacion.Productos.AjustarStock;
using Aplicacion.Productos.EliminarProducto;
using Aplicacion.Productos.ObtenerProducto;
using Aplicacion.Productos.ObtenerProductos;
using Api.Comun;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Api.Controllers;

[ApiController]
[Authorize]
[Route("api/productos")]
public sealed class ProductosController : ControllerBase
{
    [HttpPost]
    public async Task<IResult> Crear(
        CrearProductoCommand command,
        ICommandHandler<CrearProductoCommand, Guid> handler,
        CancellationToken cancellationToken
    )
    {
        var result = await handler.Handle(command, cancellationToken);

        return result.EsExitoso
            ? Results.Created($"/api/productos/{result.Valor}", new { Id = result.Valor })
            : CrearRespuestaError(result);
    }

    [HttpGet]
    public async Task<IResult> ObtenerTodos(
        [FromQuery] string? codigoBarras,
        [FromQuery] string? nombre,
        [FromQuery] bool incluirInactivos,
        IQueryHandler<ObtenerProductosQuery, IReadOnlyCollection<ProductoDto>> handler,
        CancellationToken cancellationToken
    )
    {
        var result = await handler.Handle(new ObtenerProductosQuery(codigoBarras, nombre, incluirInactivos), cancellationToken);

        return result.EsExitoso ? Results.Ok(result.Valor) : CrearRespuestaError(result);
    }

    [HttpGet("{id:guid}")]
    public async Task<IResult> ObtenerPorId(
        Guid id,
        IQueryHandler<ObtenerProductoQuery, ProductoDto> handler,
        CancellationToken cancellationToken
    )
    {
        var result = await handler.Handle(new ObtenerProductoQuery(id), cancellationToken);
        return result.EsExitoso ? Results.Ok(result.Valor) : Results.NotFound(new { result.Error.Codigo, result.Error.Mensaje });
    }

    [HttpPut("{id:guid}")]
    public async Task<IResult> Actualizar(
        Guid id,
        ActualizarProductoCommand command,
        ICommandHandler<ActualizarProductoCommand> handler,
        CancellationToken cancellationToken
    )
    {
        var result = await handler.Handle(command with { Id = id }, cancellationToken);
        return result.EsExitoso ? Results.NoContent() : CrearRespuestaError(result);
    }

    [Authorize(Roles = Roles.Administrador)]
    [HttpDelete("{id:guid}")]
    public async Task<IResult> Eliminar(
        Guid id,
        ICommandHandler<EliminarProductoCommand> handler,
        CancellationToken cancellationToken
    )
    {
        var result = await handler.Handle(new EliminarProductoCommand(id), cancellationToken);
        return result.EsExitoso ? Results.NoContent() : CrearRespuestaError(result);
    }

    [HttpPost("{id:guid}/ajustes-stock")]
    public async Task<IResult> AjustarStock(
        Guid id,
        AjustarStockCommand command,
        ICommandHandler<AjustarStockCommand> handler,
        CancellationToken cancellationToken
    )
    {
        var result = await handler.Handle(command with { ProductoId = id, UsuarioId = User.ObtenerUsuarioId() }, cancellationToken);
        return result.EsExitoso ? Results.NoContent() : CrearRespuestaError(result);
    }

    private static IResult CrearRespuestaError(Result result) => result.ARespuestaError();
}
