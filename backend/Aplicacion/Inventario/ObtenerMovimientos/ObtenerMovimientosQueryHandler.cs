using Aplicacion.Abstracciones.Persistencia;
using Aplicacion.Comun.CQRS;
using Aplicacion.Comun.Resultados;
using Dominio.Entidades.Inventario;

namespace Aplicacion.Inventario.ObtenerMovimientos;

/// <summary>
/// Kardex: devuelve los movimientos de inventario con el stock anterior y resultante.
/// El stock se reconstruye hacia atras a partir del stock actual de cada producto.
/// </summary>
public sealed class ObtenerMovimientosQueryHandler(IRepositorioMovimientoInventario movimientos, IRepositorioProducto productos)
    : IQueryHandler<ObtenerMovimientosQuery, IReadOnlyCollection<MovimientoInventarioDto>>
{
    public async Task<Result<IReadOnlyCollection<MovimientoInventarioDto>>> Handle(ObtenerMovimientosQuery query, CancellationToken cancellationToken = default)
    {
        var lista = await movimientos.ObtenerTodosAsync(query.ProductoId, cancellationToken);
        var stockActual = (await productos.ObtenerTodosAsync(cancellationToken)).ToDictionary(p => p.Id, p => p.Stock);

        var resultado = new List<MovimientoInventarioDto>(lista.Count);
        foreach (var grupo in lista.GroupBy(m => m.ProductoId))
        {
            var stock = stockActual.GetValueOrDefault(grupo.Key);
            foreach (var movimiento in grupo.OrderByDescending(m => m.Fecha))
            {
                var delta = EsEntrada(movimiento.Tipo) ? movimiento.Cantidad : -movimiento.Cantidad;
                var anterior = stock - delta;
                resultado.Add(new MovimientoInventarioDto(
                    movimiento.Id,
                    movimiento.ProductoId,
                    movimiento.Tipo.ToString(),
                    movimiento.Cantidad,
                    anterior,
                    stock,
                    movimiento.Fecha,
                    movimiento.Observacion,
                    movimiento.UsuarioId
                ));
                stock = anterior;
            }
        }

        return Result<IReadOnlyCollection<MovimientoInventarioDto>>.Exito(resultado.OrderBy(m => m.Fecha).ToArray());
    }

    public static bool EsEntrada(TipoMovimiento tipo) => tipo is TipoMovimiento.Entrada or TipoMovimiento.AjusteEntrada;
}
