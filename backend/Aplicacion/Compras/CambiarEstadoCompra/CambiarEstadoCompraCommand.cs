using Dominio.Entidades.Compras;

namespace Aplicacion.Compras.CambiarEstadoCompra;

public sealed record CambiarEstadoCompraCommand(Guid Id, EstadoCompra Estado, Guid? UsuarioId = null);
