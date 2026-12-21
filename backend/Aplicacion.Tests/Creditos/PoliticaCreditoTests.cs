using Aplicacion.Creditos;
using Aplicacion.Tests.Fakes;
using Dominio.Entidades.Creditos;
using Dominio.Entidades.Ventas;
using Xunit;

namespace Aplicacion.Tests.Creditos;

public sealed class PoliticaCreditoTests
{
    private static readonly Guid Cliente = Guid.NewGuid();

    private static async Task<RepositorioCreditoFake> ConDeuda(params decimal[] saldos)
    {
        var repo = new RepositorioCreditoFake();
        foreach (var saldo in saldos)
        {
            await repo.AgregarAsync(Credito.Crear(Guid.NewGuid(), Cliente, Guid.NewGuid(), saldo, DateTime.UtcNow.AddDays(15)), TestContext.Current.CancellationToken);
        }

        return repo;
    }

    [Fact]
    public void Normalizada_CorrigeValoresFueraDeRango()
    {
        var politica = new PoliticaCredito { DiasPlazo = 0, MontoMaximoPorCliente = 0 }.Normalizada();

        Assert.Equal(PoliticaCredito.DiasPlazoPorDefecto, politica.DiasPlazo);
        Assert.Null(politica.MontoMaximoPorCliente);
    }

    [Fact]
    public void CalcularVencimiento_UsaLosDiasDelDueno()
    {
        var venta = new DateTime(2026, 12, 21, 10, 0, 0, DateTimeKind.Utc);

        Assert.Equal(venta.AddDays(15), new PoliticaCredito { DiasPlazo = 15 }.CalcularVencimiento(venta));
    }

    [Fact]
    public async Task ValidarLimite_SinMaximo_SiemprePermite()
    {
        var repo = await ConDeuda(500);

        Assert.Null(await new PoliticaCredito().ValidarLimiteAsync(repo, Cliente, 1000, null, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task ValidarLimite_DentroDelMaximo_Permite()
    {
        var repo = await ConDeuda(12);
        var politica = new PoliticaCredito { MontoMaximoPorCliente = 20 };

        Assert.Null(await politica.ValidarLimiteAsync(repo, Cliente, 8, null, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task ValidarLimite_SuperaElMaximo_IndicaElDisponible()
    {
        var repo = await ConDeuda(12);
        var politica = new PoliticaCredito { MontoMaximoPorCliente = 20 };

        var error = await politica.ValidarLimiteAsync(repo, Cliente, 9, null, TestContext.Current.CancellationToken);

        Assert.Equal("Credito.LimiteExcedido", error!.Codigo);
        Assert.Contains("8.00", error.Mensaje);
    }

    [Fact]
    public async Task ValidarLimite_NoCuentaCreditosPagadosNiLaVentaEditada()
    {
        var repo = await ConDeuda(15, 10);
        repo.Creditos[0].RegistrarPago(15, MetodoPago.Efectivo);
        var editada = repo.Creditos[1].VentaId;
        var politica = new PoliticaCredito { MontoMaximoPorCliente = 20 };

        Assert.Null(await politica.ValidarLimiteAsync(repo, Cliente, 20, editada, TestContext.Current.CancellationToken));
    }
}
