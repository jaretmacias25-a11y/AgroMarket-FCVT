namespace Dominio.Entidades.Compras;

public class Compra
{
    public Guid Id { get; private set; }

    public Guid ProveedorId { get; private set; }

    public Guid? PedidoId { get; private set; }

    public DateTime Fecha { get; private set; }

    public DateTime FechaEntrega { get; private set; }

    public decimal Total { get; private set; }

    public EstadoCompra Estado { get; private set; }

    public ICollection<DetalleCompra> Detalles { get; private set; } = new List<DetalleCompra>();

    private Compra()
    {
    }

    private Compra(Guid proveedorId, Guid? pedidoId, DateTime fecha, DateTime fechaEntrega)
    {
        if (proveedorId == Guid.Empty)
        {
            throw new ArgumentException("El proveedor es obligatorio.", nameof(proveedorId));
        }

        Id = Guid.NewGuid();
        ProveedorId = proveedorId;
        PedidoId = pedidoId == Guid.Empty ? null : pedidoId;
        Fecha = fecha == default ? DateTime.UtcNow : fecha;
        FechaEntrega = fechaEntrega == default ? Fecha : fechaEntrega;
        Total = 0;
        Estado = EstadoCompra.Pendiente;
        Detalles = new List<DetalleCompra>();
    }

    public static Compra Crear(Guid proveedorId, DateTime? fechaEntrega = null, Guid? pedidoId = null, DateTime? fecha = null)
    {
        return new Compra(proveedorId, pedidoId, fecha ?? DateTime.UtcNow, fechaEntrega ?? default);
    }

    public void AgregarDetalle(
        Guid? productoId,
        int cantidad,
        decimal precioCompra,
        string? nombreProducto = null,
        string? codigoBarras = null
    )
    {
        var detalle = DetalleCompra.Crear(Id, productoId, cantidad, precioCompra, nombreProducto, codigoBarras);
        Detalles.Add(detalle);
        Total += detalle.Subtotal;
    }

    public void Actualizar(
        Guid proveedorId,
        DateTime fechaEntrega,
        IReadOnlyCollection<(Guid? ProductoId, string? NombreProducto, string? CodigoBarras, int Cantidad, decimal PrecioCompra)> detalles
    )
    {
        if (proveedorId == Guid.Empty)
        {
            throw new ArgumentException("El proveedor es obligatorio.", nameof(proveedorId));
        }

        if (Estado != EstadoCompra.Pendiente)
        {
            throw new InvalidOperationException("Solo se puede modificar una compra en estado pendiente.");
        }

        if (detalles.Count == 0)
        {
            throw new ArgumentException("La compra debe tener al menos un detalle.", nameof(detalles));
        }

        ProveedorId = proveedorId;
        FechaEntrega = fechaEntrega == default ? FechaEntrega : fechaEntrega;
        Detalles.Clear();
        Total = 0;

        foreach (var detalle in detalles)
        {
            AgregarDetalle(detalle.ProductoId, detalle.Cantidad, detalle.PrecioCompra, detalle.NombreProducto, detalle.CodigoBarras);
        }
    }

    /// <summary>
    /// Cambia el estado respetando las transiciones permitidas:
    /// Pendiente -> Entregado | Cancelado. Entregado y Cancelado son estados finales: una compra
    /// entregada ya ingreso al inventario y a la contabilidad, y un error se corrige con un ajuste de stock.
    /// </summary>
    public void CambiarEstado(EstadoCompra nuevoEstado)
    {
        if (!Enum.IsDefined(typeof(EstadoCompra), nuevoEstado))
        {
            throw new ArgumentException("El estado de compra no es valido.", nameof(nuevoEstado));
        }

        if (nuevoEstado == Estado)
        {
            throw new InvalidOperationException($"La compra ya se encuentra en estado {Estado}.");
        }

        if (Estado == EstadoCompra.Entregado)
        {
            throw new InvalidOperationException(
                "Una compra entregada ya ingreso al inventario y no puede cambiar de estado. Si hubo un error, use un ajuste de stock.");
        }

        var permitido = (Estado, nuevoEstado) switch
        {
            (EstadoCompra.Pendiente, EstadoCompra.Entregado) => true,
            (EstadoCompra.Pendiente, EstadoCompra.Cancelado) => true,
            _ => false,
        };

        if (!permitido)
        {
            throw new InvalidOperationException($"No se permite cambiar una compra de {Estado} a {nuevoEstado}.");
        }

        Estado = nuevoEstado;
        if (nuevoEstado == EstadoCompra.Entregado)
        {
            FechaEntrega = DateTime.UtcNow;
        }
    }

    public void Anular()
    {
        CambiarEstado(EstadoCompra.Cancelado);
    }
}
