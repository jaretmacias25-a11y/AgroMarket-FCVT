namespace Aplicacion.Inventario.ObtenerMovimientos;

public sealed record MovimientoInventarioDto(
    Guid Id,
    Guid ProductoId,
    string Tipo,
    int Cantidad,
    int StockAnterior,
    int StockResultante,
    DateTime Fecha,
    string Observacion,
    Guid? UsuarioId
);
