using Aplicacion.Abstracciones.Eventos;
using Aplicacion.Abstracciones.Persistencia;
using Aplicacion.Comun.CQRS;
using Aplicacion.Comun.Resultados;
using Aplicacion.Creditos;
using Aplicacion.Ventas.Comun;
using Dominio.Entidades.Creditos;
using Dominio.Entidades.Inventario;
using Dominio.Entidades.Ventas;

namespace Aplicacion.Ventas.RegistrarVenta;

/// <summary>
/// Registra una venta, descuenta el stock, genera el asiento contable y,
/// si el metodo de pago es credito, abre el credito del cliente (flujo alterno 2.1/2.2 del CU-05).
/// </summary>
public sealed class RegistrarVentaCommandHandler : ICommandHandler<RegistrarVentaCommand, Guid>
{
    public const int DiasPlazoCreditoPorDefecto = PoliticaCredito.DiasPlazoPorDefecto;

    private readonly IDomainEventDispatcher domainEventDispatcher;
    private readonly PoliticaCredito politicaCredito;
    private readonly IRepositorioAsientoContable repositorioAsientoContable;
    private readonly IRepositorioCliente repositorioCliente;
    private readonly IRepositorioCredito repositorioCredito;
    private readonly IRepositorioMovimientoInventario repositorioMovimientoInventario;
    private readonly IRepositorioProducto repositorioProducto;
    private readonly IRepositorioVenta repositorioVenta;
    private readonly IUnidadDeTrabajo unidadDeTrabajo;

    public RegistrarVentaCommandHandler(
        IRepositorioVenta repositorioVenta,
        IRepositorioProducto repositorioProducto,
        IRepositorioMovimientoInventario repositorioMovimientoInventario,
        IRepositorioAsientoContable repositorioAsientoContable,
        IRepositorioCliente repositorioCliente,
        IRepositorioCredito repositorioCredito,
        IUnidadDeTrabajo unidadDeTrabajo,
        IDomainEventDispatcher domainEventDispatcher,
        PoliticaCredito? politicaCredito = null
    )
    {
        this.repositorioVenta = repositorioVenta;
        this.repositorioProducto = repositorioProducto;
        this.repositorioMovimientoInventario = repositorioMovimientoInventario;
        this.repositorioAsientoContable = repositorioAsientoContable;
        this.repositorioCliente = repositorioCliente;
        this.repositorioCredito = repositorioCredito;
        this.unidadDeTrabajo = unidadDeTrabajo;
        this.domainEventDispatcher = domainEventDispatcher;
        this.politicaCredito = (politicaCredito ?? new PoliticaCredito()).Normalizada();
    }

    public async Task<Result<Guid>> Handle(RegistrarVentaCommand command, CancellationToken cancellationToken = default)
    {
        if (command.Detalles is null || command.Detalles.Count == 0)
        {
            return Result<Guid>.Fallo(new Error("Venta.SinDetalles", "La venta debe tener al menos un detalle."));
        }

        var esCredito = command.MetodoPago == MetodoPago.Credito;
        if (command.ClienteId is { } clienteId && clienteId != Guid.Empty)
        {
            var cliente = await repositorioCliente.ObtenerPorIdAsync(clienteId, cancellationToken);
            if (cliente is null)
            {
                return Result<Guid>.Fallo(new Error("Cliente.NoEncontrado", "El cliente indicado no existe."));
            }

            if (esCredito && cliente.Bloqueado)
            {
                return Result<Guid>.Fallo(new Error("Cliente.Bloqueado", "El cliente esta bloqueado y no puede comprar a credito."));
            }
        }
        else if (esCredito)
        {
            return Result<Guid>.Fallo(new Error("Venta.ClienteRequerido", "Las ventas a credito requieren un cliente registrado."));
        }

        try
        {
            var venta = Venta.Crear(command.UsuarioId, command.MetodoPago, esCredito ? true : command.EsCredito, command.Fecha, command.ClienteId);
            var movimientos = new List<MovimientoInventario>();

            foreach (var detalle in command.Detalles)
            {
                var producto = await repositorioProducto.ObtenerPorIdAsync(detalle.ProductoId, cancellationToken);
                if (producto is null)
                {
                    return Result<Guid>.Fallo(new Error("Producto.NoEncontrado", "Uno de los productos indicados no existe."));
                }

                if (!producto.Activo)
                {
                    return Result<Guid>.Fallo(new Error("Producto.Inactivo", $"El producto {producto.Nombre} esta desactivado."));
                }

                producto.DisminuirStock(detalle.Cantidad);
                venta.AgregarDetalle(detalle.ProductoId, detalle.Cantidad, detalle.PrecioUnitario);
                movimientos.Add(MovimientoInventario.CrearSalida(detalle.ProductoId, detalle.Cantidad, $"Venta {venta.NumeroFactura}", usuarioId: venta.UsuarioId));
            }

            if (esCredito)
            {
                var limite = await politicaCredito.ValidarLimiteAsync(repositorioCredito, venta.ClienteId!.Value, venta.Total, null, cancellationToken);
                if (limite is not null)
                {
                    return Result<Guid>.Fallo(limite);
                }
            }

            venta.CambiarEstado(EstadoVenta.Completada);
            venta.RegistrarEventoVentaRegistrada();

            var asiento = ContabilidadVenta.CrearAsientoVenta(venta, command.CuentaVentasId, command.CuentaCajaBancoId, command.CuentaClientesPorCobrarId);

            await repositorioVenta.AgregarAsync(venta, cancellationToken);
            await repositorioMovimientoInventario.AgregarRangoAsync(movimientos, cancellationToken);
            await repositorioAsientoContable.AgregarAsync(asiento, cancellationToken);

            if (esCredito)
            {
                var vencimiento = command.FechaVencimientoCredito ?? politicaCredito.CalcularVencimiento(venta.Fecha);
                var credito = Credito.Crear(venta.Id, venta.ClienteId!.Value, venta.UsuarioId, venta.Total, vencimiento, venta.Fecha);
                await repositorioCredito.AgregarAsync(credito, cancellationToken);
            }

            await unidadDeTrabajo.GuardarCambiosAsync(cancellationToken);

            await domainEventDispatcher.DispatchAsync(venta.EventosDominio, cancellationToken);
            venta.LimpiarEventosDominio();

            return Result<Guid>.Exito(venta.Id);
        }
        catch (ArgumentException ex)
        {
            return Result<Guid>.Fallo(new Error("Venta.DatosInvalidos", ex.Message));
        }
        catch (InvalidOperationException ex)
        {
            return Result<Guid>.Fallo(new Error("Venta.OperacionInvalida", ex.Message));
        }
    }
}
