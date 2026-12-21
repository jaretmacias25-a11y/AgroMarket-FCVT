using Aplicacion.Abstracciones.Persistencia;
using Aplicacion.Comun.CQRS;
using Aplicacion.Comun.Resultados;
using Aplicacion.Ventas.Comun;
using Dominio.Entidades.Inventario;
using Dominio.Entidades.Ventas;

namespace Aplicacion.Ventas.CambiarEstadoVenta;

/// <summary>
/// Cambia el estado de una venta. Al cancelarla devuelve el stock, reversa el asiento
/// y elimina el credito asociado (solo si aun no tiene pagos).
/// </summary>
public sealed class CambiarEstadoVentaCommandHandler(
    IRepositorioVenta ventas,
    IRepositorioProducto productos,
    IRepositorioMovimientoInventario movimientos,
    IRepositorioCredito creditos,
    IRepositorioAsientoContable asientos,
    IUnidadDeTrabajo uow
) : ICommandHandler<CambiarEstadoVentaCommand>
{
    public async Task<Result> Handle(CambiarEstadoVentaCommand c, CancellationToken ct = default)
    {
        var venta = await ventas.ObtenerPorIdAsync(c.Id, ct);
        if (venta is null) return Result.Fallo(new Error("Venta.NoEncontrada", "La venta indicada no existe."));

        try
        {
            if (c.Estado == EstadoVenta.Cancelada && venta.Estado != EstadoVenta.Cancelada)
            {
                var credito = await creditos.ObtenerPorVentaAsync(venta.Id, ct);
                if (credito is { TienePagos: true })
                {
                    return Result.Fallo(new Error("Venta.CreditoConPagos", "No se puede cancelar una venta a credito que ya tiene pagos registrados."));
                }

                foreach (var detalle in venta.Detalles)
                {
                    var producto = await productos.ObtenerPorIdAsync(detalle.ProductoId, ct);
                    if (producto is null) return Result.Fallo(new Error("Producto.NoEncontrado", "Un producto de la venta ya no existe."));
                    producto.AumentarStock(detalle.Cantidad);
                    await movimientos.AgregarAsync(MovimientoInventario.CrearEntrada(producto.Id, detalle.Cantidad, $"Cancelacion de venta {venta.NumeroFactura}", usuarioId: c.UsuarioId), ct);
                }

                if (credito is not null)
                {
                    creditos.Eliminar(credito);
                }

                await asientos.AgregarAsync(ContabilidadVenta.CrearAsientoReverso(venta.Id, venta.NumeroFactura, venta.MetodoPago, venta.Total, "Cancelacion"), ct);
            }

            venta.CambiarEstado(c.Estado);
            await uow.GuardarCambiosAsync(ct);
            return Result.Exito();
        }
        catch (ArgumentException e) { return Result.Fallo(new Error("Venta.DatosInvalidos", e.Message)); }
        catch (InvalidOperationException e) { return Result.Fallo(new Error("Venta.OperacionInvalida", e.Message)); }
    }
}
