import { useState, useMemo } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import type { Venta } from '../../../../tipos/venta.tipos'
import type { Credito } from '../../../../tipos/credito.tipos'
import type { Gasto } from '../../../../tipos/gasto.tipos'
import { MetodoPago } from '../../../../tipos/venta.tipos'
import { useColecciones } from '../../../../hooks/useColecciones'
import { hoyISO, fechaLocalISO } from '../../../../hooks/useFiltroFecha'
import estilos from './Reporte.module.css'

const fmt     = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })

// Compara la fecha local (Ecuador) del registro con el día seleccionado (YYYY-MM-DD)
function mismodia(iso: string, ref: string) {
  return fechaLocalISO(new Date(iso)) === ref
}

export function ReporteCierreDiario() {
  const { ventas: ventasData, creditos: creditosData, gastos: gastosData } = useColecciones(['ventas', 'creditos', 'gastos'])
  const ventas  = ventasData   as unknown as Venta[]
  const creditos = creditosData as unknown as Credito[]
  const gastos  = gastosData   as unknown as Gasto[]
  const [fecha, setFecha] = useState(hoyISO())

  const ventasDia     = ventas.filter(v => mismodia(v.fecha, fecha))
  const gastosDia     = gastos.filter(g => mismodia(g.fecha, fecha))
  const cobrosCredito = creditos.flatMap(c => c.pagos).filter(p => mismodia(p.fecha, fecha))

  const efectivo      = ventasDia.filter(v => v.metodoPago === MetodoPago.Efectivo).reduce((s, v) => s + v.total, 0)
  const transferencia = ventasDia.filter(v => v.metodoPago === MetodoPago.TransferenciaBancaria).reduce((s, v) => s + v.total, 0)
  const tarjeta       = ventasDia.filter(v => v.metodoPago === MetodoPago.TarjetaDebito).reduce((s, v) => s + v.total, 0)
  const otros         = ventasDia.filter(v => v.metodoPago === MetodoPago.Otro).reduce((s, v) => s + v.total, 0)
  const credVenta     = ventasDia.filter(v => v.metodoPago === MetodoPago.Credito).reduce((s, v) => s + v.total, 0)
  const cobros        = cobrosCredito.reduce((s, p) => s + p.monto, 0)
  const totalEgresos  = gastosDia.reduce((s, g) => s + g.monto, 0)
  const saldoEsperado = efectivo + transferencia + tarjeta + otros + cobros - totalEgresos

  // Gráfica: ventas por método de pago del día
  const grafData = useMemo(() => {
    const metodos = [
      { nombre: 'Efectivo',      valor: efectivo      },
      { nombre: 'Transferencia', valor: transferencia },
      { nombre: 'Tarjeta',       valor: tarjeta       },
      { nombre: 'Otros',         valor: otros         },
      { nombre: 'Crédito',       valor: credVenta     },
      { nombre: 'Cobros créd.',  valor: cobros        },
      { nombre: 'Egresos',       valor: totalEgresos  },
    ].filter(m => m.valor > 0)
    return metodos
  }, [efectivo, transferencia, tarjeta, otros, credVenta, cobros, totalEgresos, ventas, creditos, gastos])

  const filas = [
    { tipo: 'i', label: 'Ventas en efectivo',       val: efectivo      },
    { tipo: 'i', label: 'Ventas por transferencia', val: transferencia },
    { tipo: 'i', label: 'Ventas con tarjeta débito', val: tarjeta      },
    ...(otros > 0 ? [{ tipo: 'i', label: 'Ventas por otros métodos', val: otros }] : []),
    { tipo: 'i', label: 'Ventas a crédito',         val: credVenta     },
    { tipo: 'i', label: 'Cobro de créditos',        val: cobros        },
    { tipo: 'e', label: 'Gastos del día',           val: totalEgresos  },
  ]

  return (
    <div className={estilos.reporte}>
      {/* Selector de fecha */}
      <div>
        <label style={{ display: 'grid', gap: '4px', fontSize: '0.72rem', fontWeight: 900, textTransform: 'uppercase', maxWidth: '220px' }}>
          Fecha de cierre
          <input
            type="date"
            value={fecha}
            onChange={e => setFecha(e.target.value)}
            style={{ minHeight: '36px', padding: '0 10px', border: '1px solid var(--color-borde-input)', borderRadius: 'var(--radio-sm)', font: 'inherit', fontSize: '0.875rem' }}
          />
        </label>
      </div>

      {/* Gráfica */}
      <div className={estilos.panelGrafica}>
        <h3>Desglose del día por concepto</h3>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={grafData} margin={{ top: 5, right: 24, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#edf0f3" />
            <XAxis dataKey="nombre" tick={{ fontSize: 10 }} />
            <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `$${v}`} />
            <Tooltip formatter={(v) => fmt.format(Number(v))} />
            <Bar dataKey="valor" name="Monto" fill="#003d28" radius={[4, 4, 0, 0]} />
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
                <span style={{ fontWeight: 700, color: f.tipo === 'i' ? 'var(--color-exito)' : 'var(--color-error)' }}>
                  {f.tipo === 'i' ? '↑ Ingreso' : '↓ Egreso'}
                </span>
                <span>{f.label}</span>
                <strong className={estilos.der}>{fmt.format(f.val)}</strong>
              </div>
            ))}
            <div
              className={`${estilos.fila} ${estilos.filaTotales}`}
              style={{
                gridTemplateColumns: '20% 60% 20%',
                background: saldoEsperado >= 0 ? 'var(--color-exito-fondo)' : 'var(--color-error-fondo)',
                color: saldoEsperado >= 0 ? 'var(--color-exito)' : 'var(--color-error)',
              }}
            >
              <span /><span>SALDO ESPERADO EN CAJA</span>
              <strong className={estilos.der}>{fmt.format(saldoEsperado)}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
