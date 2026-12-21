namespace Dominio.Entidades.Inventario;

public class MovimientoInventario
{
    public Guid Id { get; private set; }

    public Guid ProductoId { get; private set; }

    public TipoMovimiento Tipo { get; private set; }

    public int Cantidad { get; private set; }

    public DateTime Fecha { get; private set; }

    public string Observacion { get; private set; } = string.Empty;

    /// <summary>Usuario que hizo el movimiento; vacio en los registrados antes de guardarlo.</summary>
    public Guid? UsuarioId { get; private set; }

    private MovimientoInventario()
    {
    }

    private MovimientoInventario(Guid productoId, TipoMovimiento tipo, int cantidad, DateTime fecha, string? observacion, Guid? usuarioId)
    {
        if (productoId == Guid.Empty)
        {
            throw new ArgumentException("El producto es obligatorio.", nameof(productoId));
        }

        if (!Enum.IsDefined(typeof(TipoMovimiento), tipo))
        {
            throw new ArgumentException("El tipo de movimiento no es valido.", nameof(tipo));
        }

        if (cantidad <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(cantidad), "La cantidad debe ser mayor que cero.");
        }

        Id = Guid.NewGuid();
        ProductoId = productoId;
        Tipo = tipo;
        Cantidad = cantidad;
        Fecha = fecha == default ? DateTime.UtcNow : fecha;
        Observacion = observacion?.Trim() ?? string.Empty;
        UsuarioId = usuarioId == Guid.Empty ? null : usuarioId;
    }

    public static MovimientoInventario CrearEntrada(Guid productoId, int cantidad, string? observacion = null, DateTime? fecha = null, Guid? usuarioId = null)
    {
        return new MovimientoInventario(productoId, TipoMovimiento.Entrada, cantidad, fecha ?? DateTime.UtcNow, observacion, usuarioId);
    }

    public static MovimientoInventario CrearSalida(Guid productoId, int cantidad, string? observacion = null, DateTime? fecha = null, Guid? usuarioId = null)
    {
        return new MovimientoInventario(productoId, TipoMovimiento.Salida, cantidad, fecha ?? DateTime.UtcNow, observacion, usuarioId);
    }

    public static MovimientoInventario CrearAjuste(
        Guid productoId,
        TipoAjusteStock tipo,
        int cantidad,
        string motivo,
        DateTime? fecha = null,
        Guid? usuarioId = null
    )
    {
        if (string.IsNullOrWhiteSpace(motivo))
        {
            throw new ArgumentException("El motivo del ajuste es obligatorio.", nameof(motivo));
        }

        var tipoMovimiento = tipo switch
        {
            TipoAjusteStock.Entrada => TipoMovimiento.AjusteEntrada,
            TipoAjusteStock.Salida => TipoMovimiento.AjusteSalida,
            _ => throw new ArgumentException("El tipo de ajuste no es valido.", nameof(tipo)),
        };

        return new MovimientoInventario(
            productoId,
            tipoMovimiento,
            cantidad,
            fecha ?? DateTime.UtcNow,
            $"Ajuste de inventario: {motivo.Trim()}",
            usuarioId
        );
    }
}
