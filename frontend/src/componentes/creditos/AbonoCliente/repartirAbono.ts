import type { Credito } from '../../../tipos/credito.tipos'
import { EstadoCredito } from '../../../tipos/credito.tipos'

export interface FilaReparto {
  credito: Credito
  saldo: number
  aplicado: number
  queda: number
}

/** Saldo de un crédito en centavos, para no arrastrar errores de decimales. */
const centavos = (valor: number) => Math.round(valor * 100)

/** Créditos con saldo del cliente, en el orden en que se pagan: primero el que vence antes. */
export function creditosAbiertos(creditos: Credito[]): Credito[] {
  return creditos
    .filter(c => c.estado !== EstadoCredito.Pagado && centavos(c.montoTotal - c.montoPagado) > 0)
    .sort((a, b) =>
      (a.fechaVencimiento ?? a.fechaCreacion).localeCompare(b.fechaVencimiento ?? b.fechaCreacion)
      || a.fechaCreacion.localeCompare(b.fechaCreacion))
}

/** Vista previa del reparto; es la misma regla que aplica el backend. */
export function repartirAbono(abiertos: Credito[], monto: number): FilaReparto[] {
  let restante = Math.max(0, centavos(monto))
  return abiertos.map(credito => {
    const saldo = centavos(credito.montoTotal - credito.montoPagado)
    const aplicado = Math.min(restante, saldo)
    restante -= aplicado
    return { credito, saldo: saldo / 100, aplicado: aplicado / 100, queda: (saldo - aplicado) / 100 }
  })
}
