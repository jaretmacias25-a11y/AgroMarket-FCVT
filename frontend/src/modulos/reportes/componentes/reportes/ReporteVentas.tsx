import { useMemo } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import { usePaginacion } from '../../../../hooks/usePaginacion'
import { Paginacion } from '../../../../componentes/comunes/Paginacion/Paginacion'
import { estaEnPeriodo } from '../../../../hooks/useFiltroFecha'
import type { EstadoFiltroPeriodo } from '../../../../componentes/comunes/FiltroPeriodo/FiltroPeriodo'
import type { Venta } from '../../../../tipos/venta.tipos'
import type { Cliente } from '../../../../tipos/cliente.tipos'
import type { Usuario } from '../../../../tipos/usuario.tipos'
import { useColecciones } from '../../../../hooks/useColecciones'
import { serieVentas } from './serieVentas'
import estilos from './Reporte.module.css'

const fmt = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })
function formatearFecha(iso: string) {
  return new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso))
}
function formatearHora(iso: string) {
  return new Intl.DateTimeFormat('es-EC', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

const etiquetaMetodo: Record<string, string> = {
  Efectivo: 'Efectivo', Credito: 'Crédito',
  TarjetaDebito: 'Tarjeta débito', TransferenciaBancaria: 'Transferencia', Otro: 'Otro',
}

interface Props { filtro: EstadoFiltroPeriodo }

export function ReporteVentas({ filtro }: Props) {
  const { ventas: ventasData, clientes: clientesData, usuarios: usuariosData } = useColecciones(['ventas', 'clientes', 'usuarios'])
  const ventas     = ventasData    as unknown as Venta[]
  const clienteMap = Object.fromEntries((clientesData as unknown as Cliente[]).map(c => [c.id, c.nombre]))
  const usuarioMap = Object.fromEntries((usuariosData as unknown as Usuario[]).map(u => [String(u.id), u.nombre]))
  const filtradas = useMemo(() =>
    ventas.filter(v => estaEnPeriodo(v.fecha, filtro.periodo, filtro.fechaDesde, filtro.fechaHasta)),
    [filtro, ventas, clienteMap, usuarioMap]
  )

  const totalVendido     = filtradas.reduce((s, v) => s + v.total, 0)

  // Total por día (o por mes en períodos largos), con la fecha de Ecuador y los días sin ventas en $0
  const serie = useMemo(() => serieVentas(filtradas, filtro), [filtradas, filtro])

  const paginacion = usePaginacion(filtradas, 10)

  return (
    <div className={estilos.reporte}>
      {/* Gráfica */}
      <div className={estilos.panelGrafica}>
        <h3>{serie.porMes ? 'Ventas por mes' : 'Ventas por día'}</h3>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={serie.datos} margin={{ top: 5, right: 24, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#edf0f3" vertical={false} />
            <XAxis dataKey="etiqueta" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={8} />
            <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${v}`} />
            <Tooltip formatter={(v) => fmt.format(Number(v))} labelFormatter={l => (serie.porMes ? 'Mes: ' : 'Día: ') + l} />
            <Bar dataKey="total" name="Total vendido" fill="#003d28" radius={[3, 3, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Tabla */}
      <div className={estilos.panelTabla}>
        <div className={estilos.tablaScroll}>
          <div className={estilos.tablaInterna}>
            <div className={`${estilos.fila} ${estilos.filaHead}`} style={{ gridTemplateColumns: '10% 10% 8% 18% 14% 14% 10% 8% 8%' }}>
              <span>Factura</span><span>Fecha</span><span>Hora</span>
              <span>Cliente</span><span>Vendedor</span><span>Método</span>
              <span>Tipo</span><span className={estilos.der}>Total</span><span />
            </div>
            {paginacion.datosPagina.length === 0
              ? <p className={estilos.vacio}>Sin ventas en el período seleccionado.</p>
              : paginacion.datosPagina.map(v => (
                <div key={v.id} className={estilos.fila} style={{ gridTemplateColumns: '10% 10% 8% 18% 14% 14% 10% 8% 8%' }}>
                  <span>{v.numeroFactura}</span>
                  <span>{formatearFecha(v.fecha)}</span>
                  <span>{formatearHora(v.fecha)}</span>
                  <span>{v.clienteId ? (clienteMap[v.clienteId] ?? '—') : 'Consumidor final'}</span>
                  <span>{usuarioMap[v.usuarioId] ?? v.usuarioId}</span>
                  <span>{etiquetaMetodo[v.metodoPago] ?? v.metodoPago}</span>
                  <span>{v.esCredito ? 'Crédito' : 'Contado'}</span>
                  <strong className={estilos.der}>{fmt.format(v.total)}</strong>
                  <span />
                </div>
              ))
            }
            {filtradas.length > 0 && (
              <div className={`${estilos.fila} ${estilos.filaTotales}`} style={{ gridTemplateColumns: '10% 10% 8% 18% 14% 14% 10% 8% 8%' }}>
                <span /><span /><span /><span /><span /><span />
                <span>TOTAL</span>
                <strong className={estilos.der}>{fmt.format(totalVendido)}</strong>
                <span />
              </div>
            )}
          </div>
        </div>
        <Paginacion pagina={paginacion.pagina} totalPaginas={paginacion.totalPaginas}
          total={filtradas.length} tamanoPagina={10}
          onIrAPagina={paginacion.irAPagina} onSiguiente={paginacion.paginaSiguiente}
          onAnterior={paginacion.paginaAnterior} />
      </div>
    </div>
  )
}
