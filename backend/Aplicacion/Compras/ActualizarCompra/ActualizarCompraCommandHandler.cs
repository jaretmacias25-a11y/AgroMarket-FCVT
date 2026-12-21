using Aplicacion.Abstracciones.Persistencia;
using Aplicacion.Comun.CQRS;
using Aplicacion.Comun.Resultados;

namespace Aplicacion.Compras.ActualizarCompra;

/// <summary>
/// Edita una compra que todavia esta Pendiente. Como el stock solo se mueve al
/// entregar la compra, editarla no afecta el inventario.
/// </summary>
public sealed class ActualizarCompraCommandHandler(
    IRepositorioCompra compras,
    IRepositorioProducto productos,
    IRepositorioProveedor proveedores,
    IUnidadDeTrabajo uow
) : ICommandHandler<ActualizarCompraCommand>
{
    public async Task<Result> Handle(ActualizarCompraCommand command, CancellationToken cancellationToken = default)
    {
        var compra = await compras.ObtenerPorIdAsync(command.Id, cancellationToken);
        if (compra is null) return Result.Fallo(new Error("Compra.NoEncontrada", "La compra indicada no existe."));
        if (command.Detalles is null || command.Detalles.Count == 0) return Result.Fallo(new Error("Compra.SinDetalles", "La compra debe tener al menos un detalle."));
        var proveedor = await proveedores.ObtenerPorIdAsync(command.ProveedorId, cancellationToken);
        if (proveedor is null) return Result.Fallo(new Error("Proveedor.NoEncontrado", "El proveedor indicado no existe."));
        // Una compra que ya era de un proveedor hoy inactivo se puede corregir, pero no pasarla a otro inactivo
        if (!proveedor.Activo && proveedor.Id != compra.ProveedorId)
            return Result.Fallo(new Error("Proveedor.Inactivo", "El proveedor indicado esta desactivado."));

        foreach (var detalle in command.Detalles)
        {
            if (detalle.ProductoId is { } productoId && productoId != Guid.Empty
                && await productos.ObtenerPorIdAsync(productoId, cancellationToken) is null)
            {
                return Result.Fallo(new Error("Producto.NoEncontrado", "Uno de los productos indicados no existe."));
            }
        }

        try
        {
            compra.Actualizar(
                command.ProveedorId,
                command.FechaEntrega ?? default,
                command.Detalles.Select(x => (x.ProductoId, x.NombreProducto, x.CodigoBarras, x.Cantidad, x.PrecioCompra)).ToArray()
            );
            await uow.GuardarCambiosAsync(cancellationToken);
            return Result.Exito();
        }
        catch (ArgumentException ex) { return Result.Fallo(new Error("Compra.DatosInvalidos", ex.Message)); }
        catch (InvalidOperationException ex) { return Result.Fallo(new Error("Compra.OperacionInvalida", ex.Message)); }
    }
}
