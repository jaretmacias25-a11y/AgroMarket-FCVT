using Dominio.Entidades.Ventas;

namespace Aplicacion.Ventas.ActualizarVenta;

public sealed record ActualizarVentaCommand(
    Guid Id,
    MetodoPago MetodoPago,
    bool? EsCredito,
    IReadOnlyCollection<DetalleActualizarVentaCommand> Detalles,
    Guid? ClienteId = null,
    DateTime? Fecha = null,
    Guid? UsuarioId = null
);

public sealed record DetalleActualizarVentaCommand(Guid ProductoId, int Cantidad, decimal PrecioUnitario);
