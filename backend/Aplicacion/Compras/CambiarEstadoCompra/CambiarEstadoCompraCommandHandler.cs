using Aplicacion.Abstracciones.Persistencia;
using Aplicacion.Comun.CQRS;
using Aplicacion.Comun.Resultados;
using Dominio.Entidades.Compras;
using Dominio.Entidades.Contabilidad;
using Dominio.Entidades.Inventario;

namespace Aplicacion.Compras.CambiarEstadoCompra;

/// <summary>
/// CU-07 Cambiar estado de compra.
/// - Pendiente -> Entregado: ingresa la mercaderia al inventario y registra el asiento contable.
/// - Entregado -> Cancelado: revierte el ingreso de mercaderia y el asiento.
/// - Pendiente -> Cancelado: solo cambia el estado.
/// </summary>
public sealed class CambiarEstadoCompraCommandHandler(
    IRepositorioCompra compras,
    IRepositorioProducto productos,
    IRepositorioMovimientoInventario movimientos,
    IRepositorioAsientoContable asientos,
    IUnidadDeTrabajo uow
) : ICommandHandler<CambiarEstadoCompraCommand>
{
    public async Task<Result> Handle(CambiarEstadoCompraCommand command, CancellationToken cancellationToken = default)
    {
        var compra = await compras.ObtenerPorIdAsync(command.Id, cancellationToken);
        if (compra is null) return Result.Fallo(new Error("Compra.NoEncontrada", "La compra indicada no existe."));

        try
        {
            var estadoAnterior = compra.Estado;
            compra.CambiarEstado(command.Estado);

            if (command.Estado == EstadoCompra.Entregado)
            {
                await IngresarMercaderiaAsync(compra, command.UsuarioId, cancellationToken);
            }
            else if (command.Estado == EstadoCompra.Cancelado && estadoAnterior == EstadoCompra.Entregado)
            {
                await RevertirMercaderiaAsync(compra, command.UsuarioId, cancellationToken);
            }

            await uow.GuardarCambiosAsync(cancellationToken);
            return Result.Exito();
        }
        catch (ArgumentException ex) { return Result.Fallo(new Error("Compra.DatosInvalidos", ex.Message)); }
        catch (InvalidOperationException ex) { return Result.Fallo(new Error("Compra.OperacionInvalida", ex.Message)); }
    }

    private async Task IngresarMercaderiaAsync(Compra compra, Guid? usuarioId, CancellationToken cancellationToken)
    {
        foreach (var detalle in compra.Detalles)
        {
            var producto = await ResolverProductoAsync(detalle, cancellationToken);
            if (producto is null)
            {
                // El producto aun no esta registrado: el stock se cargara al crearlo en inventario.
                continue;
            }

            detalle.AsignarProducto(producto.Id);
            producto.AumentarStock(detalle.Cantidad);
            await movimientos.AgregarAsync(MovimientoInventario.CrearEntrada(producto.Id, detalle.Cantidad, $"Compra {compra.Id}", usuarioId: usuarioId), cancellationToken);
        }

        var asiento = AsientoContable.Crear($"Recepcion de compra {compra.Id}");
        asiento.AgregarDetalle(CuentasPredeterminadas.Inventario, compra.Total, 0);
        asiento.AgregarDetalle(CuentasPredeterminadas.ProveedoresPorPagar, 0, compra.Total);
        await asientos.AgregarAsync(asiento, cancellationToken);
    }

    private async Task RevertirMercaderiaAsync(Compra compra, Guid? usuarioId, CancellationToken cancellationToken)
    {
        foreach (var detalle in compra.Detalles.Where(d => d.ProductoId.HasValue))
        {
            var producto = await productos.ObtenerPorIdAsync(detalle.ProductoId!.Value, cancellationToken)
                ?? throw new InvalidOperationException("Un producto de la compra ya no existe.");

            producto.DisminuirStock(detalle.Cantidad);
            await movimientos.AgregarAsync(MovimientoInventario.CrearSalida(producto.Id, detalle.Cantidad, $"Cancelacion de compra {compra.Id}", usuarioId: usuarioId), cancellationToken);
        }

        var asiento = AsientoContable.Crear($"Cancelacion de compra {compra.Id}");
        asiento.AgregarDetalle(CuentasPredeterminadas.ProveedoresPorPagar, compra.Total, 0);
        asiento.AgregarDetalle(CuentasPredeterminadas.Inventario, 0, compra.Total);
        await asientos.AgregarAsync(asiento, cancellationToken);
    }

    private async Task<Producto?> ResolverProductoAsync(DetalleCompra detalle, CancellationToken cancellationToken)
    {
        if (detalle.ProductoId.HasValue)
        {
            return await productos.ObtenerPorIdAsync(detalle.ProductoId.Value, cancellationToken);
        }

        if (string.IsNullOrWhiteSpace(detalle.CodigoBarras))
        {
            return null;
        }

        // La busqueda por codigo es de solo lectura: se vuelve a cargar por Id para poder actualizar el stock.
        var encontrado = await productos.ObtenerPorCodigoBarrasAsync(detalle.CodigoBarras, cancellationToken);
        return encontrado is null ? null : await productos.ObtenerPorIdAsync(encontrado.Id, cancellationToken);
    }
}
