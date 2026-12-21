import { useMemo } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { estaEnPeriodo } from '../../../../hooks/useFiltroFecha'
import type { EstadoFiltroPeriodo } from '../../../../componentes/comunes/FiltroPeriodo/FiltroPeriodo'
import type { Venta } from '../../../../tipos/venta.tipos'
import type { Gasto } from '../../../../tipos/gasto.tipos'
import type { Credito } from '../../../../tipos/credito.tipos'
import { MetodoPago } from '../../../../tipos/venta.tipos'
import { useColecciones } from '../../../../hooks/useColecciones'
import estilos from './Reporte.module.css'

const fmt     = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })

interface Props { filtro: EstadoFiltroPeriodo }

export function ReporteFlujoCaja({ filtro }: Props) {
  const { ventas: ventasData, gastos: gastosData, compras: comprasData, creditos: creditosData } = useColecciones(['ventas', 'gastos', 'compras', 'creditos'])
  const ventas  = ventasData   as unknown as Venta[]
  const gastos  = gastosData   as unknown as Gasto[]
  const creditos = creditosData as unknown as Credito[]
  const compras  = comprasData.filter(c => c.estado !== 'Cancelado')
  const vF = useMemo(() => ventas.filter(v => estaEnPeriodo(v.fecha, filtro.periodo, filtro.fechaDesde, filtro.fechaHasta)), [filtro, ventas, gastos, creditos, compras])
  const gF = useMemo(() => gastos.filter(g => estaEnPeriodo(g.fecha, filtro.periodo, filtro.fechaDesde, filtro.fechaHasta)), [filtro, ventas, gastos, creditos, compras])
  const cF = useMemo(() => compras.filter(c => estaEnPeriodo(c.fecha, filtro.periodo, filtro.fechaDesde, filtro.fechaHasta)), [filtro, ventas, gastos, creditos, compras])

  const efectivo       = vF.filter(v => v.metodoPago === MetodoPago.Efectivo).reduce((s, v) => s + v.total, 0)
  const transferencias = vF.filter(v => v.metodoPago === MetodoPago.TransferenciaBancaria).reduce((s, v) => s + v.total, 0)
  const tarjeta        = vF.filter(v => v.metodoPago === MetodoPago.TarjetaDebito).reduce((s, v) => s + v.total, 0)
  const otros          = vF.filter(v => v.metodoPago === MetodoPago.Otro).reduce((s, v) => s + v.total, 0)
  const cobrosCredito  = creditos.flatMap(c => c.pagos)
    .filter(p => estaEnPeriodo(p.fecha, filtro.periodo, filtro.fechaDesde, filtro.fechaHasta))
    .reduce((s, p) => s + p.monto, 0)
  const totalEntradas  = efectivo + transferencias + tarjeta + otros + cobrosCredito
  const totalCompras   = cF.reduce((s, c) => s + c.total, 0)
  const totalGastosOp  = gF.reduce((s, g) => s + g.monto, 0)
  const totalSalidas   = totalCompras + totalGastosOp
  const saldoFinal     = totalEntradas - totalSalidas

  const grafData = [
    { nombre: 'Entradas', valor: totalEntradas, fill: '#003d28' },
    { nombre: 'Salidas',  valor: totalSalidas,  fill: '#ff715f' },
    { nombre: 'Saldo',    valor: Math.abs(saldoFinal), fill: saldoFinal >= 0 ? '#0d6a55' : '#c2473e' },
  ]

  const filas = [
    { tipo: 'entrada', label: 'Ventas en efectivo',       val: efectivo       },
    { tipo: 'entrada', label: 'Ventas por transferencia', val: transferencias },
    { tipo: 'entrada', label: 'Ventas con tarjeta débito', val: tarjeta       },
    ...(otros > 0 ? [{ tipo: 'entrada', label: 'Ventas por otros métodos', val: otros }] : []),
    { tipo: 'entrada', label: 'Cobro de créditos',        val: cobrosCredito  },
    { tipo: 'salida',  label: 'Compras a proveedores',    val: totalCompras   },
    { tipo: 'salida',  label: 'Gastos operativos',        val: totalGastosOp  },
  ]

  return (
    <div className={estilos.reporte}>
      {/* Gráfica */}
      <div className={estilos.panelGrafica}>
        <h3>Entradas vs Salidas vs Saldo</h3>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={grafData} margin={{ top: 5, right: 24, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#edf0f3" />
            <XAxis dataKey="nombre" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${v}`} />
            <Tooltip formatter={(v) => fmt.format(Number(v))} />
            <Bar dataKey="valor" name="Monto" radius={[4, 4, 0, 0]}>
              {grafData.map((d, i) => (
                <rect key={i} fill={d.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Tabla */}
      <div className={estilos.panelTabla}>
        <div className={estilos.tablaScroll}>
          <div className={estilos.tablaInterna}>
            <div className={`${estilos.fila} ${estilos.filaHead}`} style={{ gridTemplateColumns: '20% 60% 20%' }}>
              <span>Tipo</span><span>Concepto</span><span className={estilos.der}>Monto</span>
            </div>
            {filas.map(f => (
              <div key={f.label} className={estilos.fila} style={{ gridTemplateColumns: '20% 60% 20%' }}>
                <span style={{ color: f.tipo === 'entrada' ? 'var(--color-exito)' : 'var(--color-error)', fontWeight: 700 }}>
                  {f.tipo === 'entrada' ? '↑ Entrada' : '↓ Salida'}
                </span>
                <span>{f.label}</span>
                <strong className={estilos.der}>{fmt.format(f.val)}</strong>
              </div>
            ))}
            <div className={`${estilos.fila} ${estilos.filaTotales}`} style={{ gridTemplateColumns: '20% 60% 20%', background: saldoFinal >= 0 ? 'var(--color-exito-fondo)' : 'var(--color-error-fondo)', color: saldoFinal >= 0 ? 'var(--color-exito)' : 'var(--color-error)' }}>
              <span /><span>SALDO FINAL</span>
              <strong className={estilos.der}>{fmt.format(saldoFinal)}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
