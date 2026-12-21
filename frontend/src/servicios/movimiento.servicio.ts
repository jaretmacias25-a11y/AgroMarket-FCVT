import type { MovimientoInventario } from '../tipos/producto.tipos'
import { TipoMovimiento } from '../tipos/producto.tipos'
import { http } from './http'

interface MovimientoApi {
  id: string
  productoId: string
  tipo: 'Entrada' | 'Salida' | 'AjusteEntrada' | 'AjusteSalida'
  cantidad: number
  stockAnterior: number
  stockResultante: number
  fecha: string
  observacion: string
  usuarioId: string | null
}

// Traduce el tipo técnico del backend al tipo que muestra el kardex.
function tipoKardex(m: MovimientoApi): TipoMovimiento {
  const obs = m.observacion.toLowerCase()
  if (m.tipo === 'AjusteEntrada' || m.tipo === 'AjusteSalida') return TipoMovimiento.Ajuste
  if (obs.includes('reversion') || obs.includes('cancelacion')) return TipoMovimiento.Devolucion
  return m.tipo === 'Entrada' ? TipoMovimiento.Compra : TipoMovimiento.Venta
}

export async function obtenerTodos(productoId?: string): Promise<MovimientoInventario[]> {
  const ruta = productoId ? `/movimientos-inventario?productoId=${productoId}` : '/movimientos-inventario'
  return (await http.get<MovimientoApi[]>(ruta)).map((m) => ({
    id: m.id,
    productoId: m.productoId,
    tipo: tipoKardex(m),
    cantidad: m.cantidad,
    stockAnterior: m.stockAnterior,
    stockResultante: m.stockResultante,
    fecha: m.fecha,
    observacion: m.observacion,
    usuarioId: m.usuarioId ?? undefined,
  }))
}
