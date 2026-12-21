using Api.Comun;
using Aplicacion.Comun.CQRS;
using Aplicacion.Creditos;
using Aplicacion.Creditos.ObtenerCredito;
using Aplicacion.Creditos.ObtenerCreditos;
using Aplicacion.Creditos.RegistrarCredito;
using Aplicacion.Creditos.RegistrarAbonoCliente;
using Aplicacion.Creditos.RegistrarPagoCredito;
using Dominio.Entidades.Ventas;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Api.Controllers;

/// <summary>CU-10 Gestionar creditos y CU-11 Registrar pago de credito.</summary>
[ApiController]
[Route("api/creditos")]
[Authorize]
public sealed class CreditosController : ControllerBase
{
    public sealed record RegistrarPagoCreditoRequest(
        decimal Monto,
        MetodoPago? MetodoPago,
        string? Observacion,
        Guid? CuentaCajaBancoId = null,
        Guid? CuentaClientesPorCobrarId = null
    );

    /// <summary>Normalmente los creditos se abren solos al registrar una venta a credito.</summary>
    [Authorize(Roles = Roles.Administrador)]
    [HttpPost]
    public async Task<IResult> Registrar(
        RegistrarCreditoCommand command,
        ICommandHandler<RegistrarCreditoCommand, Guid> handler,
        CancellationToken cancellationToken
    )
    {
        var result = await handler.Handle(command, cancellationToken);
        return result.EsExitoso
            ? Results.Created($"/api/creditos/{result.Valor}", new { Id = result.Valor })
            : result.ARespuestaError();
    }

    [HttpPost("{creditoId:guid}/pagos")]
    public async Task<IResult> RegistrarPago(
        Guid creditoId,
        RegistrarPagoCreditoRequest request,
        ICommandHandler<RegistrarPagoCreditoCommand> handler,
        CancellationToken cancellationToken
    )
    {
        var command = new RegistrarPagoCreditoCommand(
            creditoId,
            request.Monto,
            request.MetodoPago ?? MetodoPago.Efectivo,
            request.CuentaCajaBancoId,
            request.CuentaClientesPorCobrarId,
            request.Observacion
        );

        var result = await handler.Handle(command, cancellationToken);
        return result.EsExitoso ? Results.NoContent() : result.ARespuestaError();
    }

    /// <summary>
    /// Un solo abono del cliente que se reparte entre sus creditos abiertos, empezando por el que vence primero.
    /// Devuelve cuanto se aplico a cada credito.
    /// </summary>
    [HttpPost("~/api/clientes/{clienteId:guid}/abonos")]
    public async Task<IResult> RegistrarAbonoCliente(
        Guid clienteId,
        RegistrarPagoCreditoRequest request,
        ICommandHandler<RegistrarAbonoClienteCommand, IReadOnlyCollection<AbonoAplicadoDto>> handler,
        CancellationToken cancellationToken
    )
    {
        var command = new RegistrarAbonoClienteCommand(
            clienteId,
            request.Monto,
            request.MetodoPago ?? MetodoPago.Efectivo,
            request.CuentaCajaBancoId,
            request.CuentaClientesPorCobrarId,
            request.Observacion
        );

        var result = await handler.Handle(command, cancellationToken);
        return result.EsExitoso ? Results.Ok(result.Valor) : result.ARespuestaError();
    }

    /// <summary>Plazo y monto maximo de credito que definio el dueno (configurados en el servidor).</summary>
    [HttpGet("politica")]
    public IResult ObtenerPolitica(PoliticaCredito politica) =>
        Results.Ok(new { politica.DiasPlazo, politica.MontoMaximoPorCliente });

    [HttpGet]
    public async Task<IResult> ObtenerTodos(
        [FromQuery] Guid? clienteId,
        IQueryHandler<ObtenerCreditosQuery, IReadOnlyCollection<CreditoDto>> handler,
        CancellationToken cancellationToken
    )
    {
        var result = await handler.Handle(new ObtenerCreditosQuery(clienteId), cancellationToken);
        return result.EsExitoso ? Results.Ok(result.Valor) : result.ARespuestaError();
    }

    [HttpGet("{id:guid}")]
    public async Task<IResult> ObtenerPorId(Guid id, IQueryHandler<ObtenerCreditoQuery, CreditoDto> handler, CancellationToken cancellationToken)
    {
        var result = await handler.Handle(new ObtenerCreditoQuery(id), cancellationToken);
        return result.EsExitoso ? Results.Ok(result.Valor) : result.ARespuestaError();
    }
}
