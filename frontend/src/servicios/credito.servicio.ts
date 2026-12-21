import type { Credito } from '../tipos/credito.tipos'
import { EstadoCredito } from '../tipos/credito.tipos'
import { MetodoPago } from '../tipos/venta.tipos'
import { http } from './http'

interface CreditoApi {
  id: string
  ventaId: string
  clienteId: string
  usuarioId: string
  fechaApertura: string
  fechaVencimiento: string
  montoOriginal: number
  saldoPendiente: number
  montoPagado: number
  estado: 'Pendiente' | 'Parcial' | 'Cancelado' | 'Vencido'
  pagos: { id: string; creditoId: string; fecha: string; monto: number; metodoPago: string; observacion: string }[]
}

// El backend usa "Parcial" y "Cancelado" (= pagado por completo).
const ESTADOS: Record<CreditoApi['estado'], EstadoCredito> = {
  Pendiente: EstadoCredito.Pendiente,
  Parcial: EstadoCredito.PagoParcial,
  Cancelado: EstadoCredito.Pagado,
  Vencido: EstadoCredito.Vencido,
}

function desdeApi(c: CreditoApi): Credito {
  return {
    id: c.id,
    ventaId: c.ventaId,
    clienteId: c.clienteId,
    usuarioId: c.usuarioId,
    montoTotal: c.montoOriginal,
    montoPagado: c.montoPagado,
    estado: ESTADOS[c.estado],
    fechaCreacion: c.fechaApertura,
    fechaVencimiento: c.fechaVencimiento,
    pagos: c.pagos.map((p) => ({
      id: p.id,
      creditoId: p.creditoId,
      fecha: p.fecha,
      monto: p.monto,
      metodoPago: p.metodoPago,
      observacion: p.observacion || undefined,
    })),
  }
}

export async function obtenerTodos(): Promise<Credito[]> {
  return (await http.get<CreditoApi[]>('/creditos')).map(desdeApi)
}

export async function obtenerPorId(id: string): Promise<Credito> {
  return desdeApi(await http.get<CreditoApi>(`/creditos/${id}`))
}

export async function obtenerPorCliente(clienteId: string): Promise<Credito[]> {
  return (await http.get<CreditoApi[]>(`/creditos?clienteId=${clienteId}`)).map(desdeApi)
}

/** CU-11: registra un abono o el pago total. El backend rechaza montos mayores al saldo. */
export async function registrarPago(
  creditoId: string,
  monto: number,
  observacion?: string,
  metodoPago: MetodoPago = MetodoPago.Efectivo,
): Promise<Credito> {
  await http.post(`/creditos/${creditoId}/pagos`, { monto, observacion: observacion || null, metodoPago })
  return obtenerPorId(creditoId)
}

/** Parte de un abono que se aplicó a un crédito. */
export interface AbonoAplicado {
  creditoId: string
  ventaId: string
  montoAplicado: number
  saldoRestante: number
}

/**
 * Un solo abono del cliente que el backend reparte entre sus créditos abiertos,
 * empezando por el que vence primero. Rechaza montos mayores al saldo total del cliente.
 */
export async function registrarAbonoCliente(
  clienteId: string,
  monto: number,
  metodoPago: MetodoPago = MetodoPago.Efectivo,
  observacion?: string,
): Promise<AbonoAplicado[]> {
  return http.post<AbonoAplicado[]>(`/clientes/${clienteId}/abonos`, { monto, metodoPago, observacion: observacion || null })
}

/** Política de crédito que definió el dueño (se configura en el servidor). */
export interface PoliticaCredito {
  diasPlazo: number
  /** null = sin límite de deuda por cliente */
  montoMaximoPorCliente: number | null
}

export async function obtenerPolitica(): Promise<PoliticaCredito> {
  return http.get<PoliticaCredito>('/creditos/politica')
}
