using Aplicacion.Compras.ActualizarCompra;
using Aplicacion.Compras.RegistrarCompra;
using Aplicacion.Tests.Fakes;
using Dominio.Entidades.Compras;
using Dominio.Entidades.Proveedores;
using Xunit;

namespace Aplicacion.Tests.Compras;

public sealed class ActualizarCompraProveedorTests
{
    private static readonly DetalleRegistrarCompraCommand[] Detalle = { new(null, 5, 2m, "Queso", null) };

    private static (RepositorioCompraFake compras, Compra compra) ConCompra(Proveedor proveedor)
    {
        var compras = new RepositorioCompraFake();
        var compra = Compra.Crear(proveedor.Id, DateTime.UtcNow.AddDays(3));
        compra.AgregarDetalle(null, 5, 2m, "Queso", null);
        compras.Compras.Add(compra);
        return (compras, compra);
    }

    [Fact]
    public async Task CambiarAProveedorInactivo_SeRechaza()
    {
        var actual = Proveedor.Crear("Lacteos del Valle");
        var inactivo = Proveedor.Crear("Agroinsumos Portoviejo");
        inactivo.Desactivar();
        var (compras, compra) = ConCompra(actual);
        var handler = new ActualizarCompraCommandHandler(compras, new RepositorioProductoFake(), new RepositorioProveedorFake(actual, inactivo), new UnidadDeTrabajoFake());

        var result = await handler.Handle(new ActualizarCompraCommand(compra.Id, inactivo.Id, DateTime.UtcNow.AddDays(3), Detalle), TestContext.Current.CancellationToken);

        Assert.Equal("Proveedor.Inactivo", result.Error.Codigo);
        Assert.Equal(actual.Id, compra.ProveedorId);
    }

    [Fact]
    public async Task CompraDeUnProveedorQueSeDesactivo_SePuedeCorregir()
    {
        var proveedor = Proveedor.Crear("Agroinsumos Portoviejo");
        var (compras, compra) = ConCompra(proveedor);
        proveedor.Desactivar();
        var handler = new ActualizarCompraCommandHandler(compras, new RepositorioProductoFake(), new RepositorioProveedorFake(proveedor), new UnidadDeTrabajoFake());

        var result = await handler.Handle(new ActualizarCompraCommand(compra.Id, proveedor.Id, DateTime.UtcNow.AddDays(4), Detalle), TestContext.Current.CancellationToken);

        Assert.True(result.EsExitoso);
    }
}
