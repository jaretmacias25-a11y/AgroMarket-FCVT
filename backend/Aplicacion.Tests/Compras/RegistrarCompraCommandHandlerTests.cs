using Aplicacion.Compras.CambiarEstadoCompra;
using Aplicacion.Compras.RegistrarCompra;
using Aplicacion.Tests.Fakes;
using Dominio.Entidades.Compras;
using Dominio.Entidades.Contabilidad;
using Dominio.Entidades.Inventario;
using Dominio.Entidades.Proveedores;
using Xunit;

namespace Aplicacion.Tests.Compras;

public sealed class RegistrarCompraCommandHandlerTests
{
    private readonly RepositorioCompraFake compras = new();
    private readonly RepositorioMovimientoInventarioFake movimientos = new();
    private readonly RepositorioAsientoContableFake asientos = new();
    private readonly UnidadDeTrabajoFake uow = new();

    [Fact]
    public async Task Registrar_CompraQuedaPendienteYNoMueveStock()
    {
        var producto = Producto.Crear("001", "Arroz", 1, 2, Guid.NewGuid(), stock: 4);
        var proveedor = Proveedor.Crear("Proveedor");
        var handler = new RegistrarCompraCommandHandler(compras, new RepositorioProductoFake(producto), new RepositorioProveedorFake(proveedor), uow);

        var result = await handler.Handle(
            new RegistrarCompraCommand(proveedor.Id, DateTime.UtcNow.AddDays(2), new[]
            {
                new DetalleRegistrarCompraCommand(producto.Id, 5, 1.25m),
                new DetalleRegistrarCompraCommand(null, 2, 3m, "Producto nuevo"),
            }),
            TestContext.Current.CancellationToken
        );

        Assert.True(result.EsExitoso);
        Assert.Equal(4, producto.Stock);
        var compra = Assert.Single(compras.Compras);
        Assert.Equal(EstadoCompra.Pendiente, compra.Estado);
        Assert.Equal(12.25m, compra.Total);
        Assert.Equal(1, uow.Guardados);
    }

    [Fact]
    public async Task Registrar_ProveedorInactivo_RetornaFallo()
    {
        var proveedor = Proveedor.Crear("Proveedor");
        proveedor.Desactivar();
        var handler = new RegistrarCompraCommandHandler(compras, new RepositorioProductoFake(), new RepositorioProveedorFake(proveedor), uow);

        var result = await handler.Handle(
            new RegistrarCompraCommand(proveedor.Id, null, new[] { new DetalleRegistrarCompraCommand(null, 1, 1m, "X") }),
            TestContext.Current.CancellationToken
        );

        Assert.Equal("Proveedor.Inactivo", result.Error.Codigo);
    }

    [Fact]
    public async Task Entregar_AumentaStockCreaMovimientoYAsiento_YYaNoSePuedeCancelar()
    {
        var producto = Producto.Crear("001", "Arroz", 1, 2, Guid.NewGuid(), stock: 4);
        var repoProductos = new RepositorioProductoFake(producto);
        var compra = Compra.Crear(Guid.NewGuid());
        compra.AgregarDetalle(producto.Id, 5, 1.25m);
        await compras.AgregarAsync(compra, TestContext.Current.CancellationToken);
        var handler = new CambiarEstadoCompraCommandHandler(compras, repoProductos, movimientos, asientos, uow);

        var entregar = await handler.Handle(new CambiarEstadoCompraCommand(compra.Id, EstadoCompra.Entregado), TestContext.Current.CancellationToken);

        Assert.True(entregar.EsExitoso);
        Assert.Equal(9, producto.Stock);
        Assert.Single(movimientos.Movimientos);
        Assert.Equal(CuentasPredeterminadas.Inventario, asientos.Asientos[0].Detalles.Single(d => d.Debe > 0).CuentaContableId);

        var cancelar = await handler.Handle(new CambiarEstadoCompraCommand(compra.Id, EstadoCompra.Cancelado), TestContext.Current.CancellationToken);

        Assert.Equal("Compra.OperacionInvalida", cancelar.Error.Codigo);
        Assert.Equal(9, producto.Stock);
        Assert.Single(movimientos.Movimientos);
        Assert.Equal(EstadoCompra.Entregado, compra.Estado);
    }

    [Fact]
    public async Task CambiarEstado_TransicionNoPermitida_RetornaFallo()
    {
        var compra = Compra.Crear(Guid.NewGuid());
        compra.AgregarDetalle(null, 1, 1m, "X");
        compra.CambiarEstado(EstadoCompra.Cancelado);
        await compras.AgregarAsync(compra, TestContext.Current.CancellationToken);
        var handler = new CambiarEstadoCompraCommandHandler(compras, new RepositorioProductoFake(), movimientos, asientos, uow);

        var result = await handler.Handle(new CambiarEstadoCompraCommand(compra.Id, EstadoCompra.Entregado), TestContext.Current.CancellationToken);

        Assert.Equal("Compra.OperacionInvalida", result.Error.Codigo);
        Assert.Equal(0, uow.Guardados);
    }
}
