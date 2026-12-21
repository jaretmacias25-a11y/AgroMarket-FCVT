using Aplicacion.Compras.CambiarEstadoCompra;
using Aplicacion.Comun.CQRS;
using Aplicacion.Comun.Resultados;
using Dominio.Entidades.Compras;

namespace Aplicacion.Compras.EliminarCompra;

/// <summary>
/// Las compras no se borran fisicamente: eliminar equivale a cancelarla.
/// Solo se puede con compras Pendientes; una compra entregada no se cancela.
/// </summary>
public sealed class EliminarCompraCommandHandler(ICommandHandler<CambiarEstadoCompraCommand> cambiarEstado) : ICommandHandler<EliminarCompraCommand>
{
    public Task<Result> Handle(EliminarCompraCommand command, CancellationToken cancellationToken = default)
    {
        return cambiarEstado.Handle(new CambiarEstadoCompraCommand(command.Id, EstadoCompra.Cancelado), cancellationToken);
    }
}
