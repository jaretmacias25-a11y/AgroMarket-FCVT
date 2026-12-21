using Aplicacion.Abstracciones.Persistencia;
using Aplicacion.Comun.CQRS;
using Aplicacion.Comun.Resultados;
using Dominio.Entidades.Contabilidad;
using Dominio.Entidades.Creditos;

namespace Aplicacion.Creditos.RegistrarAbonoCliente;

public sealed class RegistrarAbonoClienteCommandHandler
    : ICommandHandler<RegistrarAbonoClienteCommand, IReadOnlyCollection<AbonoAplicadoDto>>
{
    private readonly IRepositorioAsientoContable repositorioAsientoContable;
    private readonly IRepositorioCredito repositorioCredito;
    private readonly IUnidadDeTrabajo unidadDeTrabajo;

    public RegistrarAbonoClienteCommandHandler(
        IRepositorioCredito repositorioCredito,
        IRepositorioAsientoContable repositorioAsientoContable,
        IUnidadDeTrabajo unidadDeTrabajo
    )
    {
        this.repositorioCredito = repositorioCredito;
        this.repositorioAsientoContable = repositorioAsientoContable;
        this.unidadDeTrabajo = unidadDeTrabajo;
    }

    public async Task<Result<IReadOnlyCollection<AbonoAplicadoDto>>> Handle(
        RegistrarAbonoClienteCommand command,
        CancellationToken cancellationToken = default
    )
    {
        if (command.Monto <= 0)
        {
            return Result<IReadOnlyCollection<AbonoAplicadoDto>>.Fallo(
                new Error("Credito.DatosInvalidos", "El monto del abono debe ser mayor que cero."));
        }

        // Primero el que vence antes; si vencen el mismo dia, el mas antiguo
        var abiertos = (await repositorioCredito.ObtenerPorClienteAsync(command.ClienteId, cancellationToken))
            .Where(credito => credito.Estado != EstadoCredito.Cancelado && credito.SaldoPendiente > 0)
            .OrderBy(credito => credito.FechaVencimiento)
            .ThenBy(credito => credito.FechaApertura)
            .Select(credito => credito.Id)
            .ToArray();

        if (abiertos.Length == 0)
        {
            return Result<IReadOnlyCollection<AbonoAplicadoDto>>.Fallo(
                new Error("Credito.SinSaldo", "El cliente no tiene creditos pendientes."));
        }

        // Se cargan con seguimiento de cambios para registrar los pagos
        var creditos = new List<Credito>();
        foreach (var id in abiertos)
        {
            var credito = await repositorioCredito.ObtenerPorIdAsync(id, cancellationToken);
            if (credito is not null)
            {
                creditos.Add(credito);
            }
        }

        var saldoTotal = creditos.Sum(credito => credito.SaldoPendiente);
        if (command.Monto > saldoTotal)
        {
            return Result<IReadOnlyCollection<AbonoAplicadoDto>>.Fallo(
                new Error("Credito.MontoExcedido", $"El abono supera el saldo pendiente del cliente de {saldoTotal:0.00}."));
        }

        try
        {
            var observacion = string.IsNullOrWhiteSpace(command.Observacion)
                ? "Abono del cliente repartido entre sus creditos"
                : command.Observacion;
            var restante = command.Monto;
            var aplicados = new List<AbonoAplicadoDto>();
            foreach (var credito in creditos)
            {
                if (restante <= 0)
                {
                    break;
                }

                var monto = Math.Min(restante, credito.SaldoPendiente);
                credito.RegistrarPago(monto, command.MetodoPago, observacion);
                restante -= monto;
                aplicados.Add(new AbonoAplicadoDto(credito.Id, credito.VentaId, monto, credito.SaldoPendiente));
            }

            var asiento = AsientoContable.Crear($"Abono del cliente {command.ClienteId} a {aplicados.Count} credito(s)");
            asiento.AgregarDetalle(command.CuentaCajaBancoId ?? CuentasPredeterminadas.CajaBancos, command.Monto, 0);
            asiento.AgregarDetalle(command.CuentaClientesPorCobrarId ?? CuentasPredeterminadas.ClientesPorCobrar, 0, command.Monto);
            await repositorioAsientoContable.AgregarAsync(asiento, cancellationToken);

            // Un solo guardado: se registran todos los pagos o ninguno
            await unidadDeTrabajo.GuardarCambiosAsync(cancellationToken);

            return Result<IReadOnlyCollection<AbonoAplicadoDto>>.Exito(aplicados);
        }
        catch (ArgumentException ex)
        {
            return Result<IReadOnlyCollection<AbonoAplicadoDto>>.Fallo(new Error("Credito.DatosInvalidos", ex.Message));
        }
        catch (InvalidOperationException ex)
        {
            return Result<IReadOnlyCollection<AbonoAplicadoDto>>.Fallo(new Error("Credito.OperacionInvalida", ex.Message));
        }
    }
}
