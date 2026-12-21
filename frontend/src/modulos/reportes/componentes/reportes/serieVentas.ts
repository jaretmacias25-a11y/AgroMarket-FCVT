import { fechaLocalISO } from '../../../../hooks/useFiltroFecha'
import type { EstadoFiltroPeriodo } from '../../../../componentes/comunes/FiltroPeriodo/FiltroPeriodo'

export interface PuntoSerie { etiqueta: string; total: number }

const MAX_DIAS = 62
const fechaLocal = (iso: string) => new Date(`${iso}T00:00:00`)
const etiquetaDia = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
const etiquetaMes = (d: Date) => new Intl.DateTimeFormat('es-EC', { month: 'short', year: '2-digit' }).format(d)
const claveMes = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

/** Inicio y fin (fechas locales) del período elegido en el filtro. */
function limites(filtro: EstadoFiltroPeriodo, fechas: Date[]): { inicio: Date; fin: Date } | null {
  const ref = filtro.fechaDesde ? fechaLocal(filtro.fechaDesde) : new Date()
  switch (filtro.periodo) {
    case 'dia':
      return { inicio: ref, fin: ref }
    case 'semana': {
      const dia = ref.getDay()
      const inicio = new Date(ref)
      inicio.setDate(ref.getDate() + (dia === 0 ? -6 : 1 - dia))
      const fin = new Date(inicio)
      fin.setDate(inicio.getDate() + 6)
      return { inicio, fin }
    }
    case 'mes':
      return { inicio: new Date(ref.getFullYear(), ref.getMonth(), 1), fin: new Date(ref.getFullYear(), ref.getMonth() + 1, 0) }
    case 'anio':
      return { inicio: new Date(ref.getFullYear(), 0, 1), fin: new Date(ref.getFullYear(), 11, 31) }
    case 'rango':
      return { inicio: fechaLocal(filtro.fechaDesde), fin: fechaLocal(filtro.fechaHasta || filtro.fechaDesde) }
    default: {
      if (fechas.length === 0) return null
      const orden = [...fechas].sort((a, b) => a.getTime() - b.getTime())
      return { inicio: orden[0], fin: orden[orden.length - 1] }
    }
  }
}

/**
 * Total vendido por día (o por mes si el período es largo), usando la fecha de Ecuador
 * de cada venta. Incluye los días sin ventas con $0 para que la gráfica no engañe.
 */
export function serieVentas(ventas: { fecha: string; total: number }[], filtro: EstadoFiltroPeriodo) {
  const fechas = ventas.map(v => new Date(v.fecha))
  const rango = limites(filtro, fechas)
  if (!rango) return { porMes: false, datos: [] as PuntoSerie[] }

  // No se dibujan días futuros
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const inicio = new Date(rango.inicio.getFullYear(), rango.inicio.getMonth(), rango.inicio.getDate())
  let fin = new Date(rango.fin.getFullYear(), rango.fin.getMonth(), rango.fin.getDate())
  if (fin > hoy && inicio <= hoy) fin = hoy

  const dias = Math.round((fin.getTime() - inicio.getTime()) / 86_400_000) + 1
  const porMes = filtro.periodo === 'anio' || dias > MAX_DIAS

  const totales = new Map<string, number>()
  ventas.forEach((v, i) => {
    const clave = porMes ? claveMes(fechas[i]) : fechaLocalISO(fechas[i])
    totales.set(clave, (totales.get(clave) ?? 0) + v.total)
  })

  const datos: PuntoSerie[] = []
  if (porMes) {
    for (let d = new Date(inicio.getFullYear(), inicio.getMonth(), 1); d <= fin; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      datos.push({ etiqueta: etiquetaMes(d), total: Math.round((totales.get(claveMes(d)) ?? 0) * 100) / 100 })
    }
  } else {
    for (let d = new Date(inicio); d <= fin; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      datos.push({ etiqueta: etiquetaDia(d), total: Math.round((totales.get(fechaLocalISO(d)) ?? 0) * 100) / 100 })
    }
  }
  return { porMes, datos }
}
