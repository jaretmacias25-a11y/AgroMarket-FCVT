import { useState, useMemo, useRef } from 'react'
import {
  BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import { FiltroPeriodo } from '../../../../componentes/comunes/FiltroPeriodo/FiltroPeriodo'
import { Icono } from '../../../../componentes/comunes/Icono/Icono'
import { MetodoPago } from '../../../../tipos/venta.tipos'
import { EstadoCredito } from '../../../../tipos/credito.tipos'
import type { Venta } from '../../../../tipos/venta.tipos'
import type { Credito } from '../../../../tipos/credito.tipos'
import type { Producto } from '../../../../tipos/producto.tipos'
import type { Gasto } from '../../../../tipos/gasto.tipos'
import type { EstadoFiltroPeriodo } from '../../../../componentes/comunes/FiltroPeriodo/FiltroPeriodo'
import type { NombreIcono } from '../../../../componentes/comunes/Icono/Icono'

import { ReporteVentas }           from '../../componentes/reportes/ReporteVentas'
import { ReporteVentasMetodoPago } from '../../componentes/reportes/ReporteVentasMetodoPago'
import { ReporteCreditos }         from '../../componentes/reportes/ReporteCreditos'
import { ReporteAbonos }           from '../../componentes/reportes/ReporteAbonos'
import { ReporteIngresosGastos }   from '../../componentes/reportes/ReporteIngresosGastos'
import { ReporteFlujoCaja }        from '../../componentes/reportes/ReporteFlujoCaja'
import { ReporteInventario }       from '../../componentes/reportes/ReporteInventario'
import { ReporteBajoStock }        from '../../componentes/reportes/ReporteBajoStock'
import { ReporteKardex }           from '../../componentes/reportes/ReporteKardex'
import { ReporteMasVendidos }      from '../../componentes/reportes/ReporteMasVendidos'
import { ReporteRentabilidad }     from '../../componentes/reportes/ReporteRentabilidad'
import { ReporteCierreDiario }     from '../../componentes/reportes/ReporteCierreDiario'
import { serieVentas }             from '../../componentes/reportes/serieVentas'

import { useColecciones } from '../../../../hooks/useColecciones'
import { useNotificacion } from '../../../../hooks/useNotificacion'
import { hoyISO } from '../../../../hooks/useFiltroFecha'
import { MostrarTodoContexto } from '../../../../contextos/ExportacionContexto'
import estilosReporte from '../../componentes/reportes/Reporte.module.css'
import estilos from './DashboardReportes.module.css'

/* ------------------------------------------------------------------ */
const fmt = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })

const esMismoMes = (iso: string, ref: Date) => {
  const d = new Date(iso)
  return d.getMonth() === ref.getMonth() && d.getFullYear() === ref.getFullYear()
}

/** Espera a que React pinte el reporte con todas sus filas antes de exportar o imprimir. */
const esperarPintado = () => new Promise<void>(r => requestAnimationFrame(() => setTimeout(r, 50)))

/** Convierte las filas visibles del reporte en CSV (separador ";" para Excel en español). */
function filasACsv(contenedor: HTMLElement): string | null {
  const filas = Array.from(contenedor.querySelectorAll<HTMLElement>(`.${estilosReporte.fila}`))
  if (filas.length === 0) return null
  const escapar = (v: string) => `"${v.replace(/\s+/g, ' ').trim().replace(/"/g, '""')}"`
  return filas
    .map(fila => Array.from(fila.children).map(celda => escapar(celda.textContent ?? '')).join(';'))
    .join('\r\n')
}

const COLORES = ['#003d28', '#0d6a55', '#ff715f', '#59646f', '#9b5c05', '#2c5f91']
const etiquetaMetodo: Record<string, string> = {
  [MetodoPago.Efectivo]: 'Efectivo', [MetodoPago.Credito]: 'Crédito',
  [MetodoPago.TarjetaDebito]: 'Tarjeta', [MetodoPago.TransferenciaBancaria]: 'Transferencia',
  [MetodoPago.Otro]: 'Otro',
}

type ReporteId = 'ventas' | 'ventas-metodo' | 'creditos' | 'abonos' |
  'ingresos-gastos' | 'flujo-caja' | 'inventario' | 'bajo-stock' |
  'kardex' | 'mas-vendidos' | 'rentabilidad' | 'cierre-diario'

interface OpcionMenu { id: ReporteId; titulo: string; icono: NombreIcono }

const opcionesMenu: OpcionMenu[] = [
  { id: 'ventas',          titulo: 'Ventas',             icono: 'ventas'     },
  { id: 'ventas-metodo',   titulo: 'Método de pago',     icono: 'creditos'   },
  { id: 'creditos',        titulo: 'Créditos',           icono: 'alertas'    },
  { id: 'abonos',          titulo: 'Abonos',             icono: 'mas'        },
  { id: 'ingresos-gastos', titulo: 'Ingresos y Gastos',  icono: 'tendencia'  },
  { id: 'flujo-caja',      titulo: 'Flujo de Caja',      icono: 'compras'    },
  { id: 'inventario',      titulo: 'Inventario',         icono: 'inventario' },
  { id: 'bajo-stock',      titulo: 'Bajo Stock',         icono: 'alertas'    },
  { id: 'kardex',          titulo: 'Kardex',             icono: 'calendario' },
  { id: 'mas-vendidos',    titulo: 'Más Vendidos',       icono: 'ventas'     },
  { id: 'rentabilidad',    titulo: 'Rentabilidad',       icono: 'tendencia'  },
  { id: 'cierre-diario',   titulo: 'Cierre Diario',      icono: 'calendario' },
]

const titulosReporte: Record<ReporteId, string> = {
  'ventas':          'Reporte de Ventas',
  'ventas-metodo':   'Ventas por Método de Pago',
  'creditos':        'Reporte de Créditos',
  'abonos':          'Reporte de Abonos',
  'ingresos-gastos': 'Estado de Ingresos y Gastos',
  'flujo-caja':      'Flujo de Caja',
  'inventario':      'Reporte de Inventario',
  'bajo-stock':      'Productos con Bajo Stock',
  'kardex':          'Kardex de Inventario',
  'mas-vendidos':    'Productos Más Vendidos',
  'rentabilidad':    'Rentabilidad por Producto',
  'cierre-diario':   'Cierre Diario de Caja',
}

/* ------------------------------------------------------------------ */
export function DashboardReportes() {
  const { mostrarNotificacion } = useNotificacion()
  const [reporteActivo, setReporteActivo] = useState<ReporteId | null>(null)
  const [filtroPeriodo, setFiltroPeriodo] = useState<EstadoFiltroPeriodo>({
    periodo: 'mes',
    fechaDesde: hoyISO(),
    fechaHasta: hoyISO(),
  })

  /* ---- Datos desde la API ---- */
  const datos = useColecciones(['ventas', 'compras', 'creditos', 'productos', 'gastos'])
  const ventas    = datos.ventas    as Venta[]
  const creditos  = datos.creditos  as Credito[]
  const productos = datos.productos as Producto[]
  const gastos    = datos.gastos    as Gasto[]
  const compras   = useMemo(() => datos.compras.filter(c => c.estado !== 'Cancelado'), [datos.compras])
  const refDate   = useMemo(() => new Date(), [])

  /* ---- Exportar (CU-13) e imprimir (CU-14) ---- */
  const refReporte = useRef<HTMLDivElement>(null)
  const [mostrarTodo, setMostrarTodo] = useState(false)

  async function exportarExcel() {
    if (!reporteActivo || !refReporte.current) return
    setMostrarTodo(true)
    await esperarPintado()
    const csv = filasACsv(refReporte.current)
    setMostrarTodo(false)
    if (!csv) {
      mostrarNotificacion('Este reporte no tiene una tabla para exportar', 'advertencia')
      return
    }
    const enlace = document.createElement('a')
    enlace.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }))
    enlace.download = `${titulosReporte[reporteActivo].replace(/\s+/g, '_')}_${hoyISO()}.csv`
    enlace.click()
    URL.revokeObjectURL(enlace.href)
    mostrarNotificacion('Reporte exportado', 'exito')
  }

  // "PDF" usa el diálogo de impresión del navegador (opción "Guardar como PDF").
  async function imprimir() {
    setMostrarTodo(true)
    await esperarPintado()
    window.addEventListener('afterprint', () => setMostrarTodo(false), { once: true })
    window.print()
  }

  /* ---- KPIs ---- */
  const ventasMes   = ventas.filter(v => esMismoMes(v.fecha, refDate))
  const comprasMes  = compras.filter(c => esMismoMes(c.fecha, refDate))
  const gastosMes   = gastos.filter(g => esMismoMes(g.fecha, refDate))

  const totalVentasMes  = ventasMes.reduce((s, v) => s + v.total, 0)
  const totalComprasMes = comprasMes.reduce((s, c) => s + c.total, 0)
  const totalGastosMes  = gastosMes.reduce((s, g) => s + g.monto, 0)

  // Ganancia bruta: lo que se cobró por cada producto menos lo que costó (no resta gastos operativos)
  const costoPorProd = Object.fromEntries(productos.map(p => [p.id, p.precioCompra]))
  const utilidadMes = ventasMes.reduce((suma, v) =>
    suma + v.detalles.reduce((s, d) => {
      const costo = costoPorProd[d.productoId]
      return s + (costo === undefined ? 0 : (d.precioUnitario - costo) * d.cantidad)
    }, 0)
  , 0)

  const creditosPendientes      = creditos.filter(c => c.estado !== EstadoCredito.Pagado)
  const totalCreditosPendientes = creditosPendientes.reduce((s, c) => s + (c.montoTotal - c.montoPagado), 0)
  const valorInventario         = productos.reduce((s, p) => s + p.stock * p.precioCompra, 0)

  /* ---- Datos gráficas ---- */
  // Días del mes actual hasta hoy, con la fecha de Ecuador y $0 los días sin ventas
  const ventasPorDia = useMemo(
    () => serieVentas(ventasMes, { periodo: 'mes', fechaDesde: hoyISO(), fechaHasta: hoyISO() }).datos,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ventas])

  const ventasPorMetodo = useMemo(() => {
    const mapa: Record<string, number> = {}
    ventasMes.forEach(v => { mapa[v.metodoPago] = (mapa[v.metodoPago] ?? 0) + v.total })
    return Object.entries(mapa).map(([m, total]) => ({ name: etiquetaMetodo[m] ?? m, value: total }))
  }, [ventasMes])

  const masVendidos = useMemo(() => {
    const c: Record<string, number> = {}
    ventasMes.forEach(v => v.detalles.forEach(d => { c[d.productoId] = (c[d.productoId] ?? 0) + d.cantidad }))
    return Object.entries(c).sort(([, a], [, b]) => b - a).slice(0, 5)
      .map(([id, cantidad]) => ({ nombre: (productos.find(p => p.id === id)?.nombre ?? id).slice(0, 20), cantidad }))
  }, [ventasMes, productos])

  // Últimos 6 meses: ingresos (ventas) frente a egresos (compras + gastos operativos)
  const ingresosVsGastos = useMemo(() => {
    const formatoMes = new Intl.DateTimeFormat('es-EC', { month: 'short' })
    return Array.from({ length: 6 }, (_, i) => {
      const mes = new Date(refDate.getFullYear(), refDate.getMonth() - (5 - i), 1)
      const ingresos = ventas.filter(v => esMismoMes(v.fecha, mes)).reduce((s, v) => s + v.total, 0)
      const egresos =
        compras.filter(c => esMismoMes(c.fecha, mes)).reduce((s, c) => s + c.total, 0) +
        gastos.filter(g => esMismoMes(g.fecha, mes)).reduce((s, g) => s + g.monto, 0)
      return { mes: formatoMes.format(mes), ingresos: Math.round(ingresos), gastos: Math.round(egresos) }
    })
  }, [ventas, compras, gastos, refDate])

  const sinFiltroFecha: ReporteId[] = ['inventario', 'bajo-stock', 'kardex', 'cierre-diario']

  /* ---------------------------------------------------------------- */
  return (
    <div className={estilos.pagina}>

      {/* ══ ZONA ESTÁTICA ══ */}
      <div className={estilos.zonaEstatica}>

        <div className={`${estilos.encabezado} no-imprimir`}>
          <p className={estilos.eyebrow}>Reportes</p>
          <h1>Dashboard de Reportes</h1>
        </div>

        {/* KPIs — 4 tarjetas exactas */}
        <section className={`${estilos.grillaKpi} no-imprimir`}>
          <article className={`${estilos.tarjetaKpi} ${estilos.kpiVerde}`}>
            <span>Ingresos del mes</span>
            <strong>{fmt.format(totalVentasMes)}</strong>
          </article>
          <article className={`${estilos.tarjetaKpi} ${estilos.kpiCoral}`}>
            <span>Egresos del mes</span>
            <strong>{fmt.format(totalComprasMes + totalGastosMes)}</strong>
          </article>
          <article className={`${estilos.tarjetaKpi} ${utilidadMes >= 0 ? estilos.kpiTeal : estilos.kpiCoral}`}>
            <span title="Precio de venta menos precio de compra de lo vendido en el mes. No resta los gastos operativos.">Ganancia bruta del mes</span>
            <strong>{fmt.format(utilidadMes)}</strong>
          </article>
          <article className={`${estilos.tarjetaKpi} ${estilos.kpiSlate}`}>
            <span>Valor del inventario</span>
            <strong>{fmt.format(valorInventario)}</strong>
          </article>
          <article className={`${estilos.tarjetaKpi} ${estilos.kpiCoral}`}>
            <span>Total por cobrar</span>
            <strong>{fmt.format(totalCreditosPendientes)}</strong>
          </article>
        </section>

        {/* Menú de reportes — scroll horizontal */}
        <section className={`${estilos.menuReportes} no-imprimir`}>
          <h2>Reportes disponibles</h2>
          <div className={estilos.menuScroll}>
            {opcionesMenu.map(op => (
              <button
                key={op.id}
                type="button"
                className={`${estilos.botonMenu} ${reporteActivo === op.id ? estilos.botonMenuActivo : ''}`}
                onClick={() => setReporteActivo(prev => prev === op.id ? null : op.id)}
              >
                <Icono nombre={op.icono} tamano={15} />
                <span>{op.titulo}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Gráficas del dashboard — solo cuando NO hay reporte activo */}
        {!reporteActivo && (
          <div className={estilos.grillaGraficas}>
            <section className={estilos.panelGrafica}>
              <h2>Ventas por día</h2>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={ventasPorDia} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#edf0f3" vertical={false} />
                  <XAxis dataKey="etiqueta" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={8} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${v}`} />
                  <Tooltip formatter={(v) => fmt.format(Number(v))} labelFormatter={l => 'Día: ' + l} />
                  <Bar dataKey="total" name="Total vendido" fill="#003d28" radius={[3, 3, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </section>

            <section className={estilos.panelGrafica}>
              <h2>Método de pago</h2>
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={ventasPorMetodo} dataKey="value" nameKey="name"
                    cx="50%" cy="50%" outerRadius={70}
                    label={({ percent }) => `${((percent ?? 0) * 100).toFixed(0)}%`} labelLine={false}
                  >
                    {ventasPorMetodo.map((_, i) => <Cell key={i} fill={COLORES[i % COLORES.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => fmt.format(Number(v))} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </section>

            <section className={estilos.panelGrafica}>
              <h2>Más vendidos</h2>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={masVendidos} layout="vertical" margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#edf0f3" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="nombre" tick={{ fontSize: 9 }} width={120} />
                  <Tooltip />
                  <Bar dataKey="cantidad" fill="#003d28" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </section>

            <section className={estilos.panelGrafica}>
              <h2>Ingresos vs Gastos</h2>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={ingresosVsGastos} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#edf0f3" />
                  <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${v}`} />
                  <Tooltip formatter={(v) => fmt.format(Number(v))} />
                  <Legend />
                  <Bar dataKey="ingresos" name="Ingresos" fill="#003d28" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="gastos"   name="Gastos"   fill="#ff715f" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </section>
          </div>
        )}
        {reporteActivo && (
        <section className={estilos.zonaReporte}>
          <div className={estilos.reporteEncabezado}>
            <h2 className={estilos.reporteTitulo}>{titulosReporte[reporteActivo]}</h2>

            {!sinFiltroFecha.includes(reporteActivo) && (
              <div className={`${estilos.reporteFiltro} no-imprimir`}>
                <FiltroPeriodo estado={filtroPeriodo} onChange={setFiltroPeriodo} />
              </div>
            )}

            <div className={`${estilos.reporteAcciones} no-imprimir`}>
              <button type="button" className={estilos.botonExport} onClick={imprimir} title="Guardar como PDF desde el diálogo de impresión">PDF</button>
              <button type="button" className={estilos.botonExport} onClick={exportarExcel} title="Descargar la tabla en CSV (se abre en Excel)">Excel</button>
              <button type="button" className={estilos.botonExport} onClick={imprimir}>Imprimir</button>
              <button type="button" className={estilos.botonCerrar} onClick={() => setReporteActivo(null)} aria-label="Cerrar reporte">✕</button>
            </div>
          </div>

          <div className={estilos.reporteContenido} ref={refReporte}>
            <MostrarTodoContexto.Provider value={mostrarTodo}>
            {reporteActivo === 'ventas'          && <ReporteVentas           filtro={filtroPeriodo} />}
            {reporteActivo === 'ventas-metodo'   && <ReporteVentasMetodoPago filtro={filtroPeriodo} />}
            {reporteActivo === 'creditos'        && <ReporteCreditos         filtro={filtroPeriodo} />}
            {reporteActivo === 'abonos'          && <ReporteAbonos           filtro={filtroPeriodo} />}
            {reporteActivo === 'ingresos-gastos' && <ReporteIngresosGastos   filtro={filtroPeriodo} />}
            {reporteActivo === 'flujo-caja'      && <ReporteFlujoCaja        filtro={filtroPeriodo} />}
            {reporteActivo === 'inventario'      && <ReporteInventario />}
            {reporteActivo === 'bajo-stock'      && <ReporteBajoStock />}
            {reporteActivo === 'kardex'          && <ReporteKardex />}
            {reporteActivo === 'mas-vendidos'    && <ReporteMasVendidos      filtro={filtroPeriodo} />}
            {reporteActivo === 'rentabilidad'    && <ReporteRentabilidad     filtro={filtroPeriodo} />}
            {reporteActivo === 'cierre-diario'   && <ReporteCierreDiario />}
            </MostrarTodoContexto.Provider>
          </div>
        </section>
        )}

      </div>{/* fin zonaEstatica */}

    </div>
  )
}
