import { useMemo } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { usePaginacion } from '../../../../hooks/usePaginacion'
import { Paginacion } from '../../../../componentes/comunes/Paginacion/Paginacion'
import { estaEnPeriodo } from '../../../../hooks/useFiltroFecha'
import type { EstadoFiltroPeriodo } from '../../../../componentes/comunes/FiltroPeriodo/FiltroPeriodo'
import type { Credito, PagoCredito } from '../../../../tipos/credito.tipos'
import type { Cliente } from '../../../../tipos/cliente.tipos'
import { useColecciones } from '../../../../hooks/useColecciones'
import { serieVentas } from './serieVentas'
import estilos from './Reporte.module.css'

const fmt = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })
const fmtF = (iso: string) => new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso))


interface AbonoFlat extends PagoCredito { creditoId: string; clienteId: string }

interface Props { filtro: EstadoFiltroPeriodo }

export function ReporteAbonos({ filtro }: Props) {
  const { creditos: creditosData, clientes: clientesData } = useColecciones(['creditos', 'clientes'])
  const creditos   = creditosData as unknown as Credito[]
  const clienteMap = Object.fromEntries((clientesData as unknown as Cliente[]).map(c => [c.id, c.nombre]))
  const todosAbonos: AbonoFlat[] = creditos.flatMap(c =>
    c.pagos.map(p => ({ ...p, creditoId: c.id, clienteId: c.clienteId }))
  )
  const filtrados = useMemo(() =>
    todosAbonos.filter(a => estaEnPeriodo(a.fecha, filtro.periodo, filtro.fechaDesde, filtro.fechaHasta)),
    [filtro, creditos, clienteMap, todosAbonos]
  )

  const totalRecuperado = filtrados.reduce((s, a) => s + a.monto, 0)

  // Total abonado por día (o por mes en períodos largos), con la fecha de Ecuador y los días sin abonos en $0
  const serie = useMemo(
    () => serieVentas(filtrados.map(a => ({ fecha: a.fecha, total: a.monto })), filtro),
    [filtrados, filtro])

  const paginacion = usePaginacion(filtrados, 10)

  return (
    <div className={estilos.reporte}>
      {/* Gráfica */}
      <div className={estilos.panelGrafica}>
        <h3>{serie.porMes ? 'Abonos por mes' : 'Abonos por día'}</h3>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={serie.datos} margin={{ top: 5, right: 24, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#edf0f3" vertical={false} />
            <XAxis dataKey="etiqueta" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={8} />
            <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${v}`} />
            <Tooltip formatter={(v) => fmt.format(Number(v))} labelFormatter={l => (serie.porMes ? 'Mes: ' : 'Día: ') + l} />
            <Bar dataKey="total" name="Total abonado" fill="#0f6b57" radius={[3, 3, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Tabla */}
      <div className={estilos.panelTabla}>
        <div className={estilos.tablaScroll}>
          <div className={estilos.tablaInterna}>
            <div className={`${estilos.fila} ${estilos.filaHead}`} style={{ gridTemplateColumns: '14% 26% 20% 20% 20%' }}>
              <span>Fecha</span><span>Cliente</span><span>Crédito</span>
              <span className={estilos.der}>Valor abonado</span><span>Observación</span>
            </div>
            {paginacion.datosPagina.length === 0
              ? <p className={estilos.vacio}>Sin abonos en el período.</p>
              : paginacion.datosPagina.map(a => (
                <div key={a.id} className={estilos.fila} style={{ gridTemplateColumns: '14% 26% 20% 20% 20%' }}>
                  <span>{fmtF(a.fecha)}</span>
                  <span>{clienteMap[a.clienteId] ?? a.clienteId}</span>
                  <span>{a.creditoId}</span>
                  <strong className={estilos.der}>{fmt.format(a.monto)}</strong>
                  <span>{a.observacion ?? '—'}</span>
                </div>
              ))
            }
            {filtrados.length > 0 && (
              <div className={`${estilos.fila} ${estilos.filaTotales}`} style={{ gridTemplateColumns: '14% 26% 20% 20% 20%' }}>
                <span /><span /><span>TOTAL</span>
                <strong className={estilos.der}>{fmt.format(totalRecuperado)}</strong><span />
              </div>
            )}
          </div>
        </div>
        <Paginacion pagina={paginacion.pagina} totalPaginas={paginacion.totalPaginas}
          total={filtrados.length} tamanoPagina={10}
          onIrAPagina={paginacion.irAPagina} onSiguiente={paginacion.paginaSiguiente}
          onAnterior={paginacion.paginaAnterior} />
      </div>
    </div>
  )
}
