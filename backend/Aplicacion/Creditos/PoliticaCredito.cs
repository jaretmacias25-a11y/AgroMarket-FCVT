using Aplicacion.Abstracciones.Persistencia;
using Aplicacion.Comun.Resultados;
using Dominio.Entidades.Creditos;

namespace Aplicacion.Creditos;

/// <summary>
/// Politica de credito que define el dueno del negocio: plazo para pagar y deuda maxima por cliente.
/// Se configura en el servidor (seccion "PoliticaCredito" o variables PoliticaCredito__DiasPlazo y
/// PoliticaCredito__MontoMaximoPorCliente). Un monto maximo de 0 o vacio significa sin limite.
/// </summary>
public sealed class PoliticaCredito
{
    public const string Seccion = "PoliticaCredito";
    public const int DiasPlazoPorDefecto = 30;

    public int DiasPlazo { get; init; } = DiasPlazoPorDefecto;

    public decimal? MontoMaximoPorCliente { get; init; }

    /// <summary>Corrige valores fuera de rango para que una mala configuracion no rompa las ventas.</summary>
    public PoliticaCredito Normalizada() => new()
    {
        DiasPlazo = DiasPlazo is >= 1 and <= 365 ? DiasPlazo : DiasPlazoPorDefecto,
        MontoMaximoPorCliente = MontoMaximoPorCliente is > 0 ? MontoMaximoPorCliente : null,
    };

    public DateTime CalcularVencimiento(DateTime fechaVenta) => fechaVenta.AddDays(DiasPlazo);

    /// <summary>
    /// Comprueba que la deuda del cliente mas el nuevo credito no supere el maximo.
    /// <paramref name="ventaExcluida"/> evita contar dos veces el credito de una venta que se esta editando.
    /// </summary>
    public async Task<Error?> ValidarLimiteAsync(
        IRepositorioCredito repositorio,
        Guid clienteId,
        decimal montoNuevo,
        Guid? ventaExcluida,
        CancellationToken cancellationToken
    )
    {
        if (MontoMaximoPorCliente is not { } maximo)
        {
            return null;
        }

        var deuda = (await repositorio.ObtenerPorClienteAsync(clienteId, cancellationToken))
            .Where(c => c.Estado != EstadoCredito.Cancelado && c.VentaId != ventaExcluida)
            .Sum(c => c.SaldoPendiente);

        if (deuda + montoNuevo <= maximo)
        {
            return null;
        }

        var disponible = Math.Max(0, maximo - deuda);
        return new Error(
            "Credito.LimiteExcedido",
            $"El cliente debe {deuda:0.00} y el maximo de credito por cliente es {maximo:0.00}. Credito disponible: {disponible:0.00}."
        );
    }
}
