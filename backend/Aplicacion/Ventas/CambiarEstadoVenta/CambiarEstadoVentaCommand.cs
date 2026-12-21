using Dominio.Entidades.Ventas;
namespace Aplicacion.Ventas.CambiarEstadoVenta;
public sealed record CambiarEstadoVentaCommand(Guid Id, EstadoVenta Estado, Guid? UsuarioId = null);
