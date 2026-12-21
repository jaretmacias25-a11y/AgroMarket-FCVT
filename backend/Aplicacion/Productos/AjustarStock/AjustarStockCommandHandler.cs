using Aplicacion.Abstracciones.Persistencia;
using Aplicacion.Comun.CQRS;
using Aplicacion.Comun.Resultados;
using Dominio.Entidades.Inventario;

namespace Aplicacion.Productos.AjustarStock;

public sealed class AjustarStockCommandHandler : ICommandHandler<AjustarStockCommand>
{
    private readonly IRepositorioMovimientoInventario repositorioMovimientoInventario;
    private readonly IRepositorioProducto repositorioProducto;
    private readonly IUnidadDeTrabajo unidadDeTrabajo;

    public AjustarStockCommandHandler(
        IRepositorioProducto repositorioProducto,
        IRepositorioMovimientoInventario repositorioMovimientoInventario,
        IUnidadDeTrabajo unidadDeTrabajo
    )
    {
        this.repositorioProducto = repositorioProducto;
        this.repositorioMovimientoInventario = repositorioMovimientoInventario;
        this.unidadDeTrabajo = unidadDeTrabajo;
    }

    public async Task<Result> Handle(AjustarStockCommand command, CancellationToken cancellationToken = default)
    {
        var producto = await repositorioProducto.ObtenerPorIdAsync(command.ProductoId, cancellationToken);
        if (producto is null)
        {
            return Result.Fallo(new Error("Producto.NoEncontrado", "El producto indicado no existe."));
        }

        try
        {
            producto.AjustarStock(command.Tipo, command.Cantidad);
            var movimiento = MovimientoInventario.CrearAjuste(
                producto.Id,
                command.Tipo,
                command.Cantidad,
                command.Motivo,
                usuarioId: command.UsuarioId
            );

            await repositorioMovimientoInventario.AgregarAsync(movimiento, cancellationToken);
            await unidadDeTrabajo.GuardarCambiosAsync(cancellationToken);

            return Result.Exito();
        }
        catch (ArgumentException ex)
        {
            return Result.Fallo(new Error("AjusteStock.DatosInvalidos", ex.Message));
        }
        catch (InvalidOperationException ex)
        {
            return Result.Fallo(new Error("AjusteStock.OperacionInvalida", ex.Message));
        }
    }
}
