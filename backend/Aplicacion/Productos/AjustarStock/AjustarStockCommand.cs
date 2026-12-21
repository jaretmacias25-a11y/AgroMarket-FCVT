using Dominio.Entidades.Inventario;

namespace Aplicacion.Productos.AjustarStock;

public sealed record AjustarStockCommand(
    Guid ProductoId,
    TipoAjusteStock Tipo,
    int Cantidad,
    string Motivo,
    Guid? UsuarioId = null
);
