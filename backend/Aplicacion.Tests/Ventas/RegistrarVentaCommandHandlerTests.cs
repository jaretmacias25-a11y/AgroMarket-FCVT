using Dominio.Entidades.Creditos;
using Aplicacion.Creditos;
using Aplicacion.Tests.Fakes;
using Aplicacion.Ventas.ActualizarVenta;
using Aplicacion.Ventas.CambiarEstadoVenta;
using Aplicacion.Ventas.RegistrarVenta;
using Dominio.Entidades.Clientes;
using Dominio.Entidades.Contabilidad;
using Dominio.Entidades.Inventario;
using Dominio.Entidades.Ventas;
using Xunit;

namespace Aplicacion.Tests.Ventas;

public sealed class RegistrarVentaCommandHandlerTests
{
    private readonly RepositorioVentaFake ventas = new();
    private readonly RepositorioMovimientoInventarioFake movimientos = new();
    private readonly RepositorioAsientoContableFake asientos = new();
    private readonly RepositorioCreditoFake creditos = new();
    private readonly UnidadDeTrabajoFake uow = new();
    private readonly DomainEventDispatcherFake dispatcher = new();

    private RegistrarVentaCommandHandler CrearHandler(RepositorioProductoFake productos, params Cliente[] clientes) =>
        new(ventas, productos, movimientos, asientos, new RepositorioClienteFake(clientes), creditos, uow, dispatcher);

    [Fact]
    public async Task Handle_RegistraVenta_CreaMovimientoAsientoYDespachaEvento()
    {
        var producto = Producto.Crear("001", "Arroz", 1, 2, Guid.NewGuid(), stock: 10);
        var handler = CrearHandler(new RepositorioProductoFake(producto));

        var command = new RegistrarVentaCommand(
            Guid.NewGuid(),
            MetodoPago.Efectivo,
            false,
            new[] { new DetalleRegistrarVentaCommand(producto.Id, 3, 2) }
        );

        var result = await handler.Handle(command, TestContext.Current.CancellationToken);

        Assert.True(result.EsExitoso);
        Assert.Equal(7, producto.Stock);
        Assert.Single(ventas.Ventas);
        Assert.Single(movimientos.Movimientos);
        Assert.Single(asientos.Asientos);
        Assert.Equal(6, ventas.Ventas[0].Total);
        Assert.Equal(EstadoVenta.Completada, ventas.Ventas[0].Estado);
        Assert.StartsWith("FACT-", ventas.Ventas[0].NumeroFactura);
        Assert.Equal(1, uow.Guardados);
        Assert.Single(dispatcher.Eventos);
        Assert.Empty(ventas.Ventas[0].EventosDominio);
        Assert.Empty(creditos.Creditos);

        var detalleCaja = asientos.Asientos[0].Detalles.Single(d => d.Debe > 0);
        Assert.Equal(CuentasPredeterminadas.CajaBancos, detalleCaja.CuentaContableId);
    }

    [Fact]
    public async Task Handle_SinStock_RetornaFalloYSinPersistir()
    {
        var producto = Producto.Crear("001", "Arroz", 1, 2, Guid.NewGuid(), stock: 1);
        var handler = CrearHandler(new RepositorioProductoFake(producto));

        var command = new RegistrarVentaCommand(
            Guid.NewGuid(),
            MetodoPago.Efectivo,
            false,
            new[] { new DetalleRegistrarVentaCommand(producto.Id, 2, 2) }
        );

        var result = await handler.Handle(command, TestContext.Current.CancellationToken);

        Assert.True(result.EsError);
        Assert.Equal("Venta.OperacionInvalida", result.Error.Codigo);
        Assert.Empty(ventas.Ventas);
        Assert.Empty(movimientos.Movimientos);
        Assert.Empty(asientos.Asientos);
        Assert.Equal(0, uow.Guardados);
        Assert.Empty(dispatcher.Eventos);
    }

    [Fact]
    public async Task Handle_VentaACredito_AbreCreditoDelClienteConPlazoPorDefecto()
    {
        var producto = Producto.Crear("001", "Abono", 5, 8, Guid.NewGuid(), stock: 10);
        var cliente = Cliente.Crear("1300000001", "Maria");
        var handler = CrearHandler(new RepositorioProductoFake(producto), cliente);

        var command = new RegistrarVentaCommand(
            Guid.NewGuid(),
            MetodoPago.Credito,
            true,
            new[] { new DetalleRegistrarVentaCommand(producto.Id, 2, 8) },
            ClienteId: cliente.Id
        );

        var result = await handler.Handle(command, TestContext.Current.CancellationToken);

        Assert.True(result.EsExitoso);
        var credito = Assert.Single(creditos.Creditos);
        Assert.Equal(16, credito.MontoOriginal);
        Assert.Equal(cliente.Id, credito.ClienteId);
        Assert.Equal(ventas.Ventas[0].Fecha.AddDays(RegistrarVentaCommandHandler.DiasPlazoCreditoPorDefecto).Date, credito.FechaVencimiento.Date);
        Assert.Equal(CuentasPredeterminadas.ClientesPorCobrar, asientos.Asientos[0].Detalles.Single(d => d.Debe > 0).CuentaContableId);
    }

    [Fact]
    public async Task Handle_VentaACredito_UsaElPlazoDeLaPoliticaDelDueno()
    {
        var producto = Producto.Crear("001", "Abono", 5, 8, Guid.NewGuid(), stock: 10);
        var cliente = Cliente.Crear("1300000001", "Maria");
        var handler = new RegistrarVentaCommandHandler(ventas, new RepositorioProductoFake(producto), movimientos, asientos,
            new RepositorioClienteFake(cliente), creditos, uow, dispatcher, new PoliticaCredito { DiasPlazo = 15 });

        var result = await handler.Handle(
            new RegistrarVentaCommand(Guid.NewGuid(), MetodoPago.Credito, true, new[] { new DetalleRegistrarVentaCommand(producto.Id, 1, 8) }, cliente.Id),
            TestContext.Current.CancellationToken);

        Assert.True(result.EsExitoso);
        Assert.Equal(ventas.Ventas[0].Fecha.AddDays(15).Date, creditos.Creditos[0].FechaVencimiento.Date);
    }

    [Fact]
    public async Task Handle_VentaACreditoQueSuperaElMaximo_SeRechazaSinGuardar()
    {
        var producto = Producto.Crear("001", "Abono", 5, 8, Guid.NewGuid(), stock: 10);
        var cliente = Cliente.Crear("1300000001", "Maria");
        await creditos.AgregarAsync(Credito.Crear(Guid.NewGuid(), cliente.Id, Guid.NewGuid(), 15, DateTime.UtcNow.AddDays(10)), TestContext.Current.CancellationToken);
        var handler = new RegistrarVentaCommandHandler(ventas, new RepositorioProductoFake(producto), movimientos, asientos,
            new RepositorioClienteFake(cliente), creditos, uow, dispatcher, new PoliticaCredito { MontoMaximoPorCliente = 20 });

        var result = await handler.Handle(
            new RegistrarVentaCommand(Guid.NewGuid(), MetodoPago.Credito, true, new[] { new DetalleRegistrarVentaCommand(producto.Id, 1, 8) }, cliente.Id),
            TestContext.Current.CancellationToken);

        Assert.Equal("Credito.LimiteExcedido", result.Error.Codigo);
        Assert.Empty(ventas.Ventas);
        Assert.Single(creditos.Creditos);
        Assert.Equal(0, uow.Guardados);
    }

    [Fact]
    public async Task Handle_VentaACreditoSinCliente_RetornaFallo()
    {
        var producto = Producto.Crear("001", "Abono", 5, 8, Guid.NewGuid(), stock: 10);
        var handler = CrearHandler(new RepositorioProductoFake(producto));

        var result = await handler.Handle(
            new RegistrarVentaCommand(Guid.NewGuid(), MetodoPago.Credito, true, new[] { new DetalleRegistrarVentaCommand(producto.Id, 1, 8) }),
            TestContext.Current.CancellationToken
        );

        Assert.True(result.EsError);
        Assert.Equal("Venta.ClienteRequerido", result.Error.Codigo);
        Assert.Equal(10, producto.Stock);
    }

    [Fact]
    public async Task Handle_ClienteBloqueado_NoPuedeComprarACredito()
    {
        var producto = Producto.Crear("001", "Abono", 5, 8, Guid.NewGuid(), stock: 10);
        var cliente = Cliente.Crear("1300000001", "Maria");
        cliente.Bloquear();
        var handler = CrearHandler(new RepositorioProductoFake(producto), cliente);

        var result = await handler.Handle(
            new RegistrarVentaCommand(Guid.NewGuid(), MetodoPago.Credito, true, new[] { new DetalleRegistrarVentaCommand(producto.Id, 1, 8) }, cliente.Id),
            TestContext.Current.CancellationToken
        );

        Assert.Equal("Cliente.Bloqueado", result.Error.Codigo);
        Assert.Empty(creditos.Creditos);
    }

    [Fact]
    public async Task Cancelar_VentaACreditoSinPagos_DevuelveStockYEliminaCredito()
    {
        var producto = Producto.Crear("001", "Abono", 5, 8, Guid.NewGuid(), stock: 10);
        var cliente = Cliente.Crear("1300000001", "Maria");
        var repoProductos = new RepositorioProductoFake(producto);
        var ventaId = (await CrearHandler(repoProductos, cliente).Handle(
            new RegistrarVentaCommand(Guid.NewGuid(), MetodoPago.Credito, true, new[] { new DetalleRegistrarVentaCommand(producto.Id, 3, 8) }, cliente.Id),
            TestContext.Current.CancellationToken)).Valor;

        var admin = Guid.NewGuid();
        var cancelar = new CambiarEstadoVentaCommandHandler(ventas, repoProductos, movimientos, creditos, asientos, uow);
        var result = await cancelar.Handle(new CambiarEstadoVentaCommand(ventaId, EstadoVenta.Cancelada, admin), TestContext.Current.CancellationToken);

        Assert.True(result.EsExitoso);
        Assert.Equal(10, producto.Stock);
        // Kardex: la venta queda a nombre del vendedor y la devolucion a nombre de quien cancelo
        Assert.Equal(ventas.Ventas[0].UsuarioId, movimientos.Movimientos[0].UsuarioId);
        Assert.Equal(admin, movimientos.Movimientos[^1].UsuarioId);
        Assert.Empty(creditos.Creditos);
        Assert.Equal(EstadoVenta.Cancelada, ventas.Ventas[0].Estado);
    }

    [Fact]
    public async Task Editar_VentaACreditoConPagos_NoSePermite()
    {
        var producto = Producto.Crear("001", "Abono", 5, 8, Guid.NewGuid(), stock: 10);
        var cliente = Cliente.Crear("1300000001", "Maria");
        var repoProductos = new RepositorioProductoFake(producto);
        var ventaId = (await CrearHandler(repoProductos, cliente).Handle(
            new RegistrarVentaCommand(Guid.NewGuid(), MetodoPago.Credito, true, new[] { new DetalleRegistrarVentaCommand(producto.Id, 3, 8) }, cliente.Id),
            TestContext.Current.CancellationToken)).Valor;
        creditos.Creditos[0].RegistrarPago(5, MetodoPago.Efectivo);

        var editar = new ActualizarVentaCommandHandler(ventas, repoProductos, movimientos, creditos, new RepositorioClienteFake(cliente), asientos, uow);
        var result = await editar.Handle(
            new ActualizarVentaCommand(ventaId, MetodoPago.Credito, true, new[] { new DetalleActualizarVentaCommand(producto.Id, 1, 8) }),
            TestContext.Current.CancellationToken
        );

        Assert.Equal("Venta.CreditoConPagos", result.Error.Codigo);
        Assert.Equal(7, producto.Stock);
    }
}
