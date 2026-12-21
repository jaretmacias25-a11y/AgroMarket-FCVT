using Aplicacion.Creditos.RegistrarAbonoCliente;
using Aplicacion.Tests.Fakes;
using Dominio.Entidades.Creditos;
using Dominio.Entidades.Ventas;
using Xunit;

namespace Aplicacion.Tests.Creditos;

public sealed class AbonoClienteTests
{
    private static readonly Guid Cliente = Guid.NewGuid();

    private static Credito NuevoCredito(decimal monto, int venceEnDias, Guid? cliente = null) =>
        Credito.Crear(Guid.NewGuid(), cliente ?? Cliente, Guid.NewGuid(), monto, DateTime.UtcNow.AddDays(venceEnDias));

    private static async Task<(RepositorioCreditoFake repo, RepositorioAsientoContableFake asientos, RegistrarAbonoClienteCommandHandler handler)> Preparar(params Credito[] creditos)
    {
        var repo = new RepositorioCreditoFake();
        foreach (var credito in creditos)
        {
            await repo.AgregarAsync(credito, TestContext.Current.CancellationToken);
        }

        var asientos = new RepositorioAsientoContableFake();
        return (repo, asientos, new RegistrarAbonoClienteCommandHandler(repo, asientos, new UnidadDeTrabajoFake()));
    }

    private static RegistrarAbonoClienteCommand Abono(decimal monto) =>
        new(Cliente, monto, MetodoPago.Efectivo, null, null, null);

    [Fact]
    public async Task AbonoParcial_PagaPrimeroElQueVenceAntes()
    {
        var tardio = NuevoCredito(6.50m, 30);
        var temprano = NuevoCredito(0.75m, 10);
        var (_, asientos, handler) = await Preparar(tardio, temprano);

        var result = await handler.Handle(Abono(5), TestContext.Current.CancellationToken);

        Assert.True(result.EsExitoso);
        Assert.Equal(0, temprano.SaldoPendiente);
        Assert.Equal(EstadoCredito.Cancelado, temprano.Estado);
        Assert.Equal(2.25m, tardio.SaldoPendiente);
        Assert.Equal(EstadoCredito.Parcial, tardio.Estado);
        Assert.Equal(new[] { 0.75m, 4.25m }, result.Valor!.Select(a => a.MontoAplicado));
        Assert.Single(asientos.Asientos);
    }

    [Fact]
    public async Task AbonoExacto_DejaTodosLosCreditosPagados()
    {
        var a = NuevoCredito(0.75m, 10);
        var b = NuevoCredito(6.50m, 30);
        var (_, _, handler) = await Preparar(a, b);

        var result = await handler.Handle(Abono(7.25m), TestContext.Current.CancellationToken);

        Assert.True(result.EsExitoso);
        Assert.All(new[] { a, b }, c => Assert.Equal(EstadoCredito.Cancelado, c.Estado));
    }

    [Fact]
    public async Task AbonoMayorAlSaldo_NoRegistraNada()
    {
        var a = NuevoCredito(0.75m, 10);
        var b = NuevoCredito(6.50m, 30);
        var (_, asientos, handler) = await Preparar(a, b);

        var result = await handler.Handle(Abono(8), TestContext.Current.CancellationToken);

        Assert.Equal("Credito.MontoExcedido", result.Error.Codigo);
        Assert.Equal(0.75m, a.SaldoPendiente);
        Assert.Equal(6.50m, b.SaldoPendiente);
        Assert.Empty(asientos.Asientos);
    }

    [Fact]
    public async Task IgnoraCreditosPagadosYDeOtrosClientes()
    {
        var pagado = NuevoCredito(3, 1);
        pagado.RegistrarPago(3, MetodoPago.Efectivo);
        var ajeno = NuevoCredito(4, 2, Guid.NewGuid());
        var propio = NuevoCredito(5, 30);
        var (_, _, handler) = await Preparar(pagado, ajeno, propio);

        var result = await handler.Handle(Abono(2), TestContext.Current.CancellationToken);

        Assert.True(result.EsExitoso);
        Assert.Equal(3m, propio.SaldoPendiente);
        Assert.Equal(4m, ajeno.SaldoPendiente);
        Assert.Single(result.Valor!);
    }

    [Fact]
    public async Task ClienteSinCreditos_RetornaFallo()
    {
        var (_, _, handler) = await Preparar();

        var result = await handler.Handle(Abono(1), TestContext.Current.CancellationToken);

        Assert.Equal("Credito.SinSaldo", result.Error.Codigo);
    }
}
