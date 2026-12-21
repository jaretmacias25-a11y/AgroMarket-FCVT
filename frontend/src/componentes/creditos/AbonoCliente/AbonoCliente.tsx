import { useEffect, useMemo, useState } from 'react'
import { Modal } from '../../comunes/Modal/Modal'
import type { Cliente } from '../../../tipos/cliente.tipos'
import type { Credito } from '../../../tipos/credito.tipos'
import { MetodoPago } from '../../../tipos/venta.tipos'
import * as creditoServicio from '../../../servicios/credito.servicio'
import { mensajeError } from '../../../servicios/http'
import { useNotificacion } from '../../../hooks/useNotificacion'
import { creditosAbiertos, repartirAbono } from './repartirAbono'
import estilos from './AbonoCliente.module.css'

const fmt = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })
const fecha = (iso: string) =>
  new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(iso))

const METODOS: { valor: MetodoPago; etiqueta: string }[] = [
  { valor: MetodoPago.Efectivo, etiqueta: 'Efectivo' },
  { valor: MetodoPago.TarjetaDebito, etiqueta: 'Tarjeta débito' },
  { valor: MetodoPago.TransferenciaBancaria, etiqueta: 'Transferencia' },
  { valor: MetodoPago.Otro, etiqueta: 'Otro' },
]

interface AbonoClienteProps {
  /** Cliente al que se abona; null cierra la ventana. */
  cliente: Cliente | null
  /** Todos los créditos del cliente (se usan solo los que tienen saldo). */
  creditos: Credito[]
  onCerrar: () => void
  /** Se llama después de guardar, para recargar los datos de la pantalla. */
  onRegistrado: () => void
}

/** Un solo abono para todos los créditos abiertos del cliente, repartido desde el que vence primero. */
export function AbonoCliente({ cliente, creditos, onCerrar, onRegistrado }: AbonoClienteProps) {
  const { mostrarNotificacion } = useNotificacion()
  const [monto, setMonto] = useState('')
  const [metodo, setMetodo] = useState<MetodoPago>(MetodoPago.Efectivo)
  const [observacion, setObservacion] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (cliente) { setMonto(''); setMetodo(MetodoPago.Efectivo); setObservacion(''); setError(null) }
  }, [cliente])

  const abiertos = useMemo(() => creditosAbiertos(creditos), [creditos])
  const saldoTotal = useMemo(
    () => abiertos.reduce((s, c) => s + Math.round((c.montoTotal - c.montoPagado) * 100), 0) / 100,
    [abiertos])
  const valor = parseFloat(monto)
  const reparto = useMemo(() => repartirAbono(abiertos, isNaN(valor) ? 0 : valor), [abiertos, valor])
  const quedaTotal = reparto.reduce((s, f) => s + f.queda, 0)

  async function guardar() {
    if (!cliente) return
    if (!monto || isNaN(valor) || valor <= 0) { setError('Ingrese un monto mayor que 0.'); return }
    if (Math.round(valor * 100) > Math.round(saldoTotal * 100)) {
      setError(`El abono no puede superar el saldo total del cliente (${fmt.format(saldoTotal)}).`); return
    }
    setGuardando(true)
    try {
      const aplicados = await creditoServicio.registrarAbonoCliente(cliente.id, valor, metodo, observacion)
      const pagados = aplicados.filter(a => a.saldoRestante === 0).length
      mostrarNotificacion(
        `Abono de ${fmt.format(valor)} registrado en ${aplicados.length} crédito(s)` +
          (pagados > 0 ? `; ${pagados} quedaron pagados` : ''),
        'exito')
      onRegistrado()
      onCerrar()
    } catch (e) {
      mostrarNotificacion(mensajeError(e, 'No se pudo registrar el abono'), 'error')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal abierto={cliente !== null} titulo={cliente ? `Abonar al cliente — ${cliente.nombre}` : ''}
      onCerrar={onCerrar} ancho="mediano">
      {cliente && (
        <div className={estilos.contenido}>
          <div className={estilos.resumen}>
            <span>Saldo total del cliente</span>
            <strong>{fmt.format(saldoTotal)}</strong>
            <small>{abiertos.length} crédito(s) con saldo</small>
          </div>

          {abiertos.length === 0 ? (
            <p className={estilos.vacio}>Este cliente no tiene créditos pendientes.</p>
          ) : (
            <>
              <div className={estilos.filaCampos}>
                <div className={estilos.campo}>
                  <label htmlFor="abono-monto">Monto del abono <span className={estilos.requerido}>*</span></label>
                  <div className={estilos.montoConBoton}>
                    <input id="abono-monto" type="number" min="0.01" step="0.01" max={saldoTotal}
                      value={monto} placeholder="0.00" disabled={guardando}
                      onChange={e => { setMonto(e.target.value); setError(null) }} />
                    <button type="button" className={estilos.botonSecundario} disabled={guardando}
                      onClick={() => { setMonto(saldoTotal.toFixed(2)); setError(null) }}>
                      Pagar todo
                    </button>
                  </div>
                  {error && <span className={estilos.mensajeError} role="alert">{error}</span>}
                </div>
                <div className={estilos.campo}>
                  <label htmlFor="abono-metodo">Método de pago</label>
                  <select id="abono-metodo" value={metodo} disabled={guardando}
                    onChange={e => setMetodo(e.target.value as MetodoPago)}>
                    {METODOS.map(m => <option key={m.valor} value={m.valor}>{m.etiqueta}</option>)}
                  </select>
                </div>
              </div>

              <div className={estilos.campo}>
                <label htmlFor="abono-observacion">Observación (opcional)</label>
                <input id="abono-observacion" type="text" value={observacion} disabled={guardando}
                  placeholder="Ej: Abono en efectivo" onChange={e => setObservacion(e.target.value)} />
              </div>

              <div>
                <h3 className={estilos.subtitulo}>Cómo se reparte el abono</h3>
                <p className={estilos.ayuda}>Primero se paga el crédito que vence antes.</p>
                <div className={estilos.tabla} role="table" aria-label="Reparto del abono">
                  <div className={`${estilos.fila} ${estilos.cabecera}`} role="row">
                    <span>Crédito</span><span>Vence</span>
                    <span className={estilos.derecha}>Saldo</span>
                    <span className={estilos.derecha}>Se aplica</span>
                    <span className={estilos.derecha}>Queda</span>
                  </div>
                  {reparto.map(f => (
                    <div key={f.credito.id} className={estilos.fila} role="row">
                      <span>{fecha(f.credito.fechaCreacion)} · {fmt.format(f.credito.montoTotal)}</span>
                      <span>{f.credito.fechaVencimiento ? fecha(f.credito.fechaVencimiento) : '—'}</span>
                      <span className={estilos.derecha}>{fmt.format(f.saldo)}</span>
                      <strong className={`${estilos.derecha} ${f.aplicado > 0 ? estilos.aplicado : ''}`}>
                        {fmt.format(f.aplicado)}
                      </strong>
                      <span className={estilos.derecha}>
                        {f.queda === 0 ? <span className={estilos.pagado}>Pagado</span> : fmt.format(f.queda)}
                      </span>
                    </div>
                  ))}
                  <div className={`${estilos.fila} ${estilos.total}`} role="row">
                    <span>Total</span><span />
                    <span className={estilos.derecha}>{fmt.format(saldoTotal)}</span>
                    <strong className={estilos.derecha}>{fmt.format(isNaN(valor) ? 0 : Math.min(valor, saldoTotal))}</strong>
                    <strong className={estilos.derecha}>{fmt.format(quedaTotal)}</strong>
                  </div>
                </div>
              </div>
            </>
          )}

          <div className={estilos.botones}>
            <button type="button" className={estilos.botonSecundario} onClick={onCerrar} disabled={guardando}>
              Cancelar
            </button>
            {abiertos.length > 0 && (
              <button type="button" className={estilos.botonPrimario} onClick={guardar} disabled={guardando}>
                {guardando ? 'Registrando...' : 'Registrar abono'}
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
