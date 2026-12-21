using Dominio.Entidades.Ventas;

namespace Aplicacion.Creditos.RegistrarAbonoCliente;

/// <summary>
/// Un solo abono de un cliente que se reparte entre sus creditos abiertos,
/// empezando por el que vence primero.
/// </summary>
public sealed record RegistrarAbonoClienteCommand(
    Guid ClienteId,
    decimal Monto,
    MetodoPago MetodoPago,
    Guid? CuentaCajaBancoId,
    Guid? CuentaClientesPorCobrarId,
    string? Observacion
);

/// <summary>Parte del abono que se aplico a cada credito.</summary>
public sealed record AbonoAplicadoDto(Guid CreditoId, Guid VentaId, decimal MontoAplicado, decimal SaldoRestante);
