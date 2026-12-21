using Aplicacion.Abstracciones.Persistencia;
using Aplicacion.Comun.CQRS;
using Aplicacion.Comun.Resultados;
using Aplicacion.Creditos;
using Aplicacion.Ventas.Comun;
using Aplicacion.Ventas.RegistrarVenta;
using Dominio.Entidades.Creditos;
using Dominio.Entidades.Inventario;
using Dominio.Entidades.Ventas;

namespace Aplicacion.Ventas.ActualizarVenta;

/// <summary>
/// Edita una venta (CU-10 vendedor, con restricciones):
/// - no se puede editar una venta cancelada;
/// - no se puede editar una venta a credito que ya tiene abonos.
/// Revierte el stock de la venta original, aplica el nuevo detalle y sincroniza el credito.
/// </summary>
public sealed class ActualizarVentaCommandHandler(
    IRepositorioVenta ventas,
    IRepositorioProducto productos,
    IRepositorioMovimientoInventario movimientos,
    IRepositorioCredito creditos,
    IRepositorioCliente clientes,
    IRepositorioAsientoContable asientos,
    IUnidadDeTrabajo uow,
    PoliticaCredito? politicaCredito = null
) : ICommandHandler<ActualizarVentaCommand>
{
    private readonly PoliticaCredito politica = (politicaCredito ?? new PoliticaCredito()).Normalizada();

    public async Task<Result> Handle(ActualizarVentaCommand command, CancellationToken ct = default)
    {
        var venta = await ventas.ObtenerPorIdAsync(command.Id, ct);
        if (venta is null) return Result.Fallo(new Error("Venta.NoEncontrada", "La venta indicada no existe."));
        if (command.Detalles is null || command.Detalles.Count == 0) return Result.Fallo(new Error("Venta.SinDetalles", "La venta debe tener al menos un detalle."));

        var credito = await creditos.ObtenerPorVentaAsync(venta.Id, ct);
        if (credito is { TienePagos: true })
        {
            return Result.Fallo(new Error("Venta.CreditoConPagos", "No se puede editar una venta a credito que ya tiene pagos registrados."));
        }

        var esCredito = command.MetodoPago == MetodoPago.Credito;
        var clienteId = command.ClienteId is { } id && id != Guid.Empty ? id : venta.ClienteId;
        if (esCredito)
        {
            if (clienteId is null) return Result.Fallo(new Error("Venta.ClienteRequerido", "Las ventas a credito requieren un cliente registrado."));
            var cliente = await clientes.ObtenerPorIdAsync(clienteId.Value, ct);
            if (cliente is null) return Result.Fallo(new Error("Cliente.NoEncontrado", "El cliente indicado no existe."));
            if (cliente.Bloqueado && credito is null) return Result.Fallo(new Error("Cliente.Bloqueado", "El cliente esta bloqueado y no puede comprar a credito."));
        }

        try
        {
            var metodoAnterior = venta.MetodoPago;
            var totalAnterior = venta.Total;

            foreach (var detalle in venta.Detalles.ToArray())
            {
                var producto = await productos.ObtenerPorIdAsync(detalle.ProductoId, ct);
                if (producto is null) return Result.Fallo(new Error("Producto.NoEncontrado", "Un producto de la venta ya no existe."));
                producto.AumentarStock(detalle.Cantidad);
                await movimientos.AgregarAsync(MovimientoInventario.CrearEntrada(producto.Id, detalle.Cantidad, $"Reversion de venta {venta.NumeroFactura}", usuarioId: command.UsuarioId), ct);
            }

            foreach (var detalle in command.Detalles)
            {
                var producto = await productos.ObtenerPorIdAsync(detalle.ProductoId, ct);
                if (producto is null) return Result.Fallo(new Error("Producto.NoEncontrado", "Uno de los productos indicados no existe."));
                producto.DisminuirStock(detalle.Cantidad);
                await movimientos.AgregarAsync(MovimientoInventario.CrearSalida(producto.Id, detalle.Cantidad, $"Actualizacion de venta {venta.NumeroFactura}", usuarioId: command.UsuarioId), ct);
            }

            venta.Actualizar(
                command.MetodoPago,
                esCredito ? true : command.EsCredito,
                command.Detalles.Select(x => (x.ProductoId, x.Cantidad, x.PrecioUnitario)).ToArray(),
                clienteId,
                command.Fecha
            );

            if (esCredito)
            {
                var limite = await politica.ValidarLimiteAsync(creditos, clienteId!.Value, venta.Total, venta.Id, ct);
                if (limite is not null)
                {
                    return Result.Fallo(limite);
                }
            }

            await asientos.AgregarAsync(ContabilidadVenta.CrearAsientoReverso(venta.Id, venta.NumeroFactura, metodoAnterior, totalAnterior, "Reverso por edicion"), ct);
            await asientos.AgregarAsync(ContabilidadVenta.CrearAsientoVenta(venta), ct);

            if (esCredito && credito is null)
            {
                await creditos.AgregarAsync(Credito.Crear(venta.Id, clienteId!.Value, venta.UsuarioId, venta.Total, politica.CalcularVencimiento(venta.Fecha), venta.Fecha), ct);
            }
            else if (esCredito && credito is not null)
            {
                credito.AjustarMonto(venta.Total);
            }
            else if (!esCredito && credito is not null)
            {
                creditos.Eliminar(credito);
            }

            await uow.GuardarCambiosAsync(ct);
            return Result.Exito();
        }
        catch (ArgumentException e) { return Result.Fallo(new Error("Venta.DatosInvalidos", e.Message)); }
        catch (InvalidOperationException e) { return Result.Fallo(new Error("Venta.OperacionInvalida", e.Message)); }
    }
}
