import { useState, useMemo, useEffect } from 'react'
import { useAuth } from '../../../../hooks/useAuth'
import { useNotificacion } from '../../../../hooks/useNotificacion'
import { useFiltroFecha, fechaReferenciaISO, estaEnPeriodo, hoyISO } from '../../../../hooks/useFiltroFecha'
import { usePaginacion } from '../../../../hooks/usePaginacion'
import { RolUsuario } from '../../../../constantes/roles'
import { EstadoCredito } from '../../../../tipos/credito.tipos'
import type { Credito, PagoCredito } from '../../../../tipos/credito.tipos'
import type { Cliente } from '../../../../tipos/cliente.tipos'
import * as creditoServicio from '../../../../servicios/credito.servicio'
import { Icono } from '../../../../componentes/comunes/Icono/Icono'
import { Modal } from '../../../../componentes/comunes/Modal/Modal'
import { FiltroPeriodo } from '../../../../componentes/comunes/FiltroPeriodo/FiltroPeriodo'
import { Paginacion } from '../../../../componentes/comunes/Paginacion/Paginacion'
import { useColecciones } from '../../../../hooks/useColecciones'
import { mensajeError } from '../../../../servicios/http'
import { AbonoCliente } from '../../../../componentes/creditos/AbonoCliente/AbonoCliente'
import { creditosAbiertos as conSaldo } from '../../../../componentes/creditos/AbonoCliente/repartirAbono'
import estilos from './ListaCreditos.module.css'

/* ------------------------------------------------------------------ */
const fmt = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })

function formatearFecha(iso: string) {
  return new Intl.DateTimeFormat('es-EC', {
    day: '2-digit', month: 'short', year: 'numeric',
  }).format(new Date(iso))
}

const etiquetaEstado: Record<EstadoCredito, string> = {
  [EstadoCredito.Pendiente]:   'Pendiente',
  [EstadoCredito.PagoParcial]: 'Pago parcial',
  [EstadoCredito.Pagado]:      'Pagado',
  [EstadoCredito.Vencido]:     'Vencido',
}

const colorEstado: Record<EstadoCredito, string> = {
  [EstadoCredito.Pendiente]:   estilos.badgePendiente,
  [EstadoCredito.PagoParcial]: estilos.badgePagoParcial,
  [EstadoCredito.Pagado]:      estilos.badgePagado,
  [EstadoCredito.Vencido]:     estilos.badgeVencido,
}

const DIAS_AVISO_VENCIMIENTO = 7

/* Errores del formulario de pago */
interface ErroresPago { monto?: string }

export function ListaCreditos() {
  const { usuario }             = useAuth()
  const { mostrarNotificacion } = useNotificacion()
  const esAdmin = usuario?.rol === RolUsuario.Administrador

  /* ---- Datos desde la API ---- */
  const datos = useColecciones(['creditos', 'clientes'])
  const [creditos, setCreditos] = useState<Credito[]>([])
  useEffect(() => setCreditos(datos.creditos), [datos.creditos])

  /* Mapa de clientes para búsqueda y visualización */
  const clientePorId: Record<string, Cliente> = useMemo(
    () => Object.fromEntries(datos.clientes.map(c => [c.id, c])), [datos.clientes])

  /* ---- Filtro de período sobre fechaCreacion ---- */
  const { filtroEstado: filtroPeriodo, setFiltroEstado: setFiltroPeriodo, datosFiltrados: _creditosPeriodo } =
    useFiltroFecha(creditos as unknown as Record<string, unknown>[], 'fechaCreacion', 'todo')
  const creditosPeriodo = _creditosPeriodo as unknown as Credito[]

  /* ---- Filtros adicionales ---- */
  const [busqueda, setBusqueda]           = useState('')
  const [estadoFiltro, setEstadoFiltro]   = useState<EstadoCredito | 'todos'>('todos')

  const creditosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return creditosPeriodo.filter(c => {
      const cliente = clientePorId[c.clienteId]
      // Búsqueda por todos los campos del cliente
      const matchBusqueda = !q || (
        (cliente?.nombre    ?? '').toLowerCase().includes(q) ||
        (cliente?.cedula    ?? '').includes(q) ||
        (cliente?.correo    ?? '').toLowerCase().includes(q) ||
        (cliente?.telefono  ?? '').includes(q) ||
        c.id.toLowerCase().includes(q)
      )
      const matchEstado = estadoFiltro === 'todos' || c.estado === estadoFiltro
      return matchBusqueda && matchEstado
    })
  }, [creditosPeriodo, busqueda, estadoFiltro, clientePorId])

  /* ---- Paginación ---- */
  const paginacion = usePaginacion(creditosFiltrados, 10)

  /* ---- Métricas ---- */
  const fechaRef = fechaReferenciaISO(creditos as unknown as Record<string, unknown>[], 'fechaCreacion')

  const creditosAbiertos = creditos.filter(c =>
    c.estado === EstadoCredito.Pendiente || c.estado === EstadoCredito.PagoParcial
  )
  const creditosVencidos = creditos.filter(c => c.estado === EstadoCredito.Vencido)
  const limiteAviso = Date.now() + DIAS_AVISO_VENCIMIENTO * 24 * 60 * 60 * 1000
  const creditosProximosVencer = creditosAbiertos.filter(c =>
    c.fechaVencimiento !== undefined && new Date(c.fechaVencimiento).getTime() <= limiteAviso
  )

  // Abonos recibidos este mes, sin importar cuándo se abrió el crédito
  const pagosDelMes = useMemo(() =>
    creditos.flatMap(c => (c.pagos ?? []).filter(p => estaEnPeriodo(p.fecha, 'mes', fechaRef, fechaRef))),
    [creditos, fechaRef]
  )
  const creditosConPagosMes = new Set(pagosDelMes.map(p => p.creditoId)).size

  const totalAbiertos       = creditosAbiertos.reduce((s, c) => s + (c.montoTotal - c.montoPagado), 0)
  const totalVencidos        = creditosVencidos.reduce((s, c) => s + (c.montoTotal - c.montoPagado), 0)
  const totalPagadoMes       = pagosDelMes.reduce((s, p) => s + p.monto, 0)

  /* ---- Modal registrar pago ---- */
  const [creditoPago, setCreditoPago]     = useState<Credito | null>(null)
  const [montoPago, setMontoPago]         = useState('')
  const [observacionPago, setObservacion] = useState('')
  const [erroresPago, setErroresPago]     = useState<ErroresPago>({})
  const [guardandoPago, setGuardandoPago] = useState(false)

  async function registrarPago() {
    const monto = parseFloat(montoPago)
    const e: ErroresPago = {}
    if (!montoPago || isNaN(monto) || monto <= 0) e.monto = 'Ingresa un monto mayor que 0.'
    else if (creditoPago && monto > (creditoPago.montoTotal - creditoPago.montoPagado))
      e.monto = 'El monto no puede superar el saldo pendiente.'
    if (Object.keys(e).length > 0) { setErroresPago(e); return }

    setGuardandoPago(true)
    try {
      const actualizado = await creditoServicio.registrarPago(creditoPago!.id, monto, observacionPago)
      setCreditos(prev => prev.map(c => c.id === actualizado.id ? actualizado : c))
      mostrarNotificacion('Pago registrado correctamente', 'exito')
      setCreditoPago(null); setMontoPago(''); setObservacion(''); setErroresPago({})
    } catch (error) {
      mostrarNotificacion(mensajeError(error, 'No se pudo registrar el pago'), 'error')
    } finally {
      setGuardandoPago(false)
    }
  }

  /* ---- Modal detalle ---- */
  const [creditoDetalle, setCreditoDetalle] = useState<Credito | null>(null)

  /* ---- Abono único a todos los créditos del cliente ---- */
  const [clienteAbono, setClienteAbono] = useState<Cliente | null>(null)
  const abiertosPorCliente = useMemo(() => {
    const mapa: Record<string, number> = {}
    creditos.forEach(c => { if (conSaldo([c]).length) mapa[c.clienteId] = (mapa[c.clienteId] ?? 0) + 1 })
    return mapa
  }, [creditos])

  /* ---------------------------------------------------------------- */
  return (
    <div className={estilos.pagina}>

      {/* Encabezado */}
      <div className={estilos.encabezado}>
        <div>
          <p className={estilos.eyebrow}>Principal / Créditos</p>
          <h1>Administración de Créditos</h1>
        </div>
      </div>

      {/* ---- Métricas ---- */}
      {esAdmin ? (
        /* Admin: 5 tarjetas */
        <section className={`${estilos.grillametrica} ${estilos.grilla5}`} aria-label="Resumen de créditos">
          <article className={`${estilos.tarjeta} ${estilos.tarjetaVerde}`}>
            <div className={`${estilos.iconoTarjeta} ${estilos.iconoVerde}`}><Icono nombre="creditos" tamano={18} /></div>
            <span>Créditos abiertos</span>
            <strong>{fmt.format(totalAbiertos)}</strong>
            <p>{creditosAbiertos.length} créditos</p>
          </article>
          <article className={`${estilos.tarjeta} ${estilos.tarjetaAmarillo}`}>
            <div className={`${estilos.iconoTarjeta} ${estilos.iconoAmarillo}`}><Icono nombre="alertas" tamano={18} /></div>
            <span>Próximos a vencer</span>
            <strong>{creditosProximosVencer.length}</strong>
            <p>Vencen en {DIAS_AVISO_VENCIMIENTO} días o menos</p>
          </article>
          <article className={`${estilos.tarjeta} ${estilos.tarjetaCoral}`}>
            <div className={`${estilos.iconoTarjeta} ${estilos.iconoCoral}`}><Icono nombre="alertas" tamano={18} /></div>
            <span>Vencidos</span>
            <strong>{fmt.format(totalVencidos)}</strong>
            <p>{creditosVencidos.length} créditos</p>
          </article>
          <article className={`${estilos.tarjeta} ${estilos.tarjetaTeal}`}>
            <div className={`${estilos.iconoTarjeta} ${estilos.iconoTeal}`}><Icono nombre="ventas" tamano={18} /></div>
            <span>Pagado este mes</span>
            <strong>{fmt.format(totalPagadoMes)}</strong>
            <p>{creditosConPagosMes} créditos</p>
          </article>
          {/* <article className={`${estilos.tarjeta} ${estilos.tarjetaSlate}`}>
            <div className={`${estilos.iconoTarjeta} ${estilos.iconoSlate}`}><Icono nombre="tendencia" tamano={18} /></div>
            <span>Total cobrado</span>
            <strong>{fmt.format(totalCobrado)}</strong>
            <p>acumulado histórico</p>
          </article> */}
        </section>
      ) : (
        /* Vendedor: 3 tarjetas */
        <section className={`${estilos.grillametrica} ${estilos.grilla3}`} aria-label="Resumen de créditos">
          <article className={`${estilos.tarjeta} ${estilos.tarjetaVerde}`}>
            <div className={`${estilos.iconoTarjeta} ${estilos.iconoVerde}`}><Icono nombre="creditos" tamano={18} /></div>
            <span>Créditos abiertos</span>
            <strong>{creditosAbiertos.length}</strong>
            <p>pendientes de cobro</p>
          </article>
          <article className={`${estilos.tarjeta} ${estilos.tarjetaAmarillo}`}>
            <div className={`${estilos.iconoTarjeta} ${estilos.iconoAmarillo}`}><Icono nombre="alertas" tamano={18} /></div>
            <span>Próximos a vencer</span>
            <strong>{creditosProximosVencer.length}</strong>
            <p>vencen en {DIAS_AVISO_VENCIMIENTO} días o menos</p>
          </article>
          <article className={`${estilos.tarjeta} ${estilos.tarjetaCoral}`}>
            <div className={`${estilos.iconoTarjeta} ${estilos.iconoCoral}`}><Icono nombre="alertas" tamano={18} /></div>
            <span>Vencidos</span>
            <strong>{creditosVencidos.length}</strong>
            <p>sin pagar</p>
          </article>
        </section>
      )}

      {/* ---- Filtros ---- */}
      <div className={estilos.toolbar}>
        <label className={estilos.campoFiltro}>
          <span>Buscar cliente</span>
          <input
            type="search"
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            placeholder="Nombre, cédula, correo o teléfono..."
          />
        </label>
        <FiltroPeriodo estado={filtroPeriodo} onChange={setFiltroPeriodo} etiquetaFecha="Fecha creación" permitirTodo />
        <label className={estilos.campoFiltro}>
          <span>Estado</span>
          <select value={estadoFiltro} onChange={e => setEstadoFiltro(e.target.value as EstadoCredito | 'todos')}>
            <option value="todos">Todos los estados</option>
            {Object.values(EstadoCredito).map(est => (
              <option key={est} value={est}>{etiquetaEstado[est]}</option>
            ))}
          </select>
        </label>
        <button type="button" className={estilos.botonSecundario} style={{ alignSelf: 'flex-end' }}
          onClick={() => {
            setBusqueda('')
            setEstadoFiltro('todos')
            setFiltroPeriodo({ periodo: 'todo', fechaDesde: hoyISO(), fechaHasta: hoyISO() })
          }}>
          Limpiar filtros
        </button>
      </div>

      {/* ---- Tabla ---- */}
      <section className={estilos.panelTabla}>
        <div className={estilos.tablaScroll}>
          <div className={estilos.tablaInterna}>

            <div className={estilos.filaEncabezado}>
              <span>Cliente</span>
              <span className={estilos.derecha}>Monto total</span>
              <span className={estilos.derecha}>Pagado</span>
              <span className={estilos.derecha}>Saldo pendiente</span>
              <span className={estilos.centro}>Estado</span>
              <span>Fecha creación</span>
              <span className={estilos.centro}>Acciones</span>
            </div>

            {paginacion.datosPagina.length === 0 ? (
              <p className={estilos.vacio}>No hay créditos para los filtros seleccionados.</p>
            ) : (
              paginacion.datosPagina.map(credito => {
                const cliente    = clientePorId[credito.clienteId]
                const saldo      = credito.montoTotal - credito.montoPagado
                const bloqueado  = credito.estado === EstadoCredito.Vencido
                return (
                  <div
                    key={credito.id}
                    className={`${estilos.filaDetalle} ${bloqueado ? estilos.filaVencida : ''}`}
                  >
                    <div className={estilos.celdaCliente}>
                      <strong>{cliente?.nombre ?? credito.clienteId}</strong>
                      {cliente?.cedula && <small>{cliente.cedula}</small>}
                      {(cliente?.bloqueado || bloqueado) && (
                        <span className={estilos.etiquetaBloqueado}
                          title={cliente?.bloqueado ? 'Cliente bloqueado: no puede comprar a crédito' : 'Crédito vencido: cliente atrasado en sus pagos'}>
                          {cliente?.bloqueado ? 'Bloqueado' : 'Atrasado'}
                        </span>
                      )}
                    </div>
                    <span className={estilos.derecha}>{fmt.format(credito.montoTotal)}</span>
                    <span className={estilos.derecha}>{fmt.format(credito.montoPagado)}</span>
                    <strong className={`${estilos.derecha} ${saldo > 0 ? estilos.saldoPendiente : ''}`}>
                      {fmt.format(saldo)}
                    </strong>
                    <div className={estilos.centro}>
                      <span className={`${estilos.badge} ${colorEstado[credito.estado]}`}>
                        {etiquetaEstado[credito.estado]}
                      </span>
                    </div>
                    <span className={estilos.fecha}>{formatearFecha(credito.fechaCreacion)}</span>
                    <div className={`${estilos.acciones} ${estilos.centro}`}>
                      <button
                        type="button"
                        className={estilos.botonAccion}
                        title="Ver detalle"
                        onClick={() => setCreditoDetalle(credito)}
                      >
                        <Icono nombre="ojo" tamano={15} />
                      </button>
                      {credito.estado !== EstadoCredito.Pagado && (
                        <button
                          type="button"
                          className={`${estilos.botonAccion} ${estilos.botonPago}`}
                          title="Registrar pago"
                          onClick={() => { setCreditoPago(credito); setMontoPago(''); setObservacion('') }}
                        >
                          <Icono nombre="mas" tamano={15} />
                        </button>
                      )}
                      {credito.estado !== EstadoCredito.Pagado && cliente && (abiertosPorCliente[credito.clienteId] ?? 0) > 1 && (
                        <button
                          type="button"
                          className={`${estilos.botonAccion} ${estilos.botonPago}`}
                          title={`Abonar a todos los créditos del cliente (${abiertosPorCliente[credito.clienteId]})`}
                          aria-label="Abonar a todos los créditos del cliente"
                          onClick={() => setClienteAbono(cliente)}
                        >
                          <Icono nombre="creditos" tamano={15} />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        <Paginacion
          pagina={paginacion.pagina}
          totalPaginas={paginacion.totalPaginas}
          total={creditosFiltrados.length}
          tamanoPagina={10}
          onIrAPagina={paginacion.irAPagina}
          onSiguiente={paginacion.paginaSiguiente}
          onAnterior={paginacion.paginaAnterior}
        />
      </section>

      {/* ---- Modal registrar pago ---- */}
      <Modal
        abierto={creditoPago !== null}
        titulo={creditoPago ? `Registrar pago — ${clientePorId[creditoPago.clienteId]?.nombre ?? creditoPago.clienteId}` : ''}
        onCerrar={() => setCreditoPago(null)}
        ancho="pequeno"
      >
        {creditoPago && (
          <div className={estilos.formPago}>
            <div className={estilos.resumenCredito}>
              <p><span>Monto total:</span><strong>{fmt.format(creditoPago.montoTotal)}</strong></p>
              <p><span>Ya pagado:</span><strong>{fmt.format(creditoPago.montoPagado)}</strong></p>
              <p><span>Saldo pendiente:</span>
                <strong className={estilos.saldoPendiente}>
                  {fmt.format(creditoPago.montoTotal - creditoPago.montoPagado)}
                </strong>
              </p>
            </div>

            <div className={estilos.campo}>
              <label htmlFor="monto-pago">
                Monto del pago <span className={estilos.requerido}>*</span>
              </label>
              <input
                id="monto-pago"
                type="number"
                min="0.01"
                step="0.01"
                max={creditoPago.montoTotal - creditoPago.montoPagado}
                value={montoPago}
                onChange={e => { setMontoPago(e.target.value); setErroresPago({}) }}
                disabled={guardandoPago}
                placeholder="0.00"
              />
              {erroresPago.monto && (
                <span className={estilos.mensajeError} role="alert">{erroresPago.monto}</span>
              )}
            </div>

            <div className={estilos.campo}>
              <label htmlFor="observacion-pago">Observación (opcional)</label>
              <input
                id="observacion-pago"
                type="text"
                value={observacionPago}
                onChange={e => setObservacion(e.target.value)}
                disabled={guardandoPago}
                placeholder="Ej: Abono en efectivo"
              />
            </div>

            <div className={estilos.botonesConfirmar}>
              <button
                type="button"
                className={estilos.botonSecundario}
                onClick={() => setCreditoPago(null)}
                disabled={guardandoPago}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={estilos.botonPrimario}
                onClick={registrarPago}
                disabled={guardandoPago}
              >
                {guardandoPago ? 'Registrando...' : 'Registrar pago'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ---- Abono único del cliente ---- */}
      <AbonoCliente
        cliente={clienteAbono}
        creditos={clienteAbono ? creditos.filter(c => c.clienteId === clienteAbono.id) : []}
        onCerrar={() => setClienteAbono(null)}
        onRegistrado={() => { void datos.recargar() }}
      />

      {/* ---- Modal detalle ---- */}
      <Modal
        abierto={creditoDetalle !== null}
        titulo={creditoDetalle ? `Detalle de crédito — ${creditoDetalle.id}` : ''}
        onCerrar={() => setCreditoDetalle(null)}
        ancho="mediano"
      >
        {creditoDetalle && (
          <div className={estilos.detalleModal}>
            <div className={estilos.detalleGrid}>
              <div><span>Cliente</span>
                <strong>{clientePorId[creditoDetalle.clienteId]?.nombre ?? creditoDetalle.clienteId}</strong>
              </div>
              <div><span>Cédula</span>
                <strong>{clientePorId[creditoDetalle.clienteId]?.cedula ?? '—'}</strong>
              </div>
              <div><span>Monto total</span><strong>{fmt.format(creditoDetalle.montoTotal)}</strong></div>
              <div><span>Monto pagado</span><strong>{fmt.format(creditoDetalle.montoPagado)}</strong></div>
              <div><span>Saldo pendiente</span>
                <strong className={estilos.saldoPendiente}>
                  {fmt.format(creditoDetalle.montoTotal - creditoDetalle.montoPagado)}
                </strong>
              </div>
              <div><span>Estado</span>
                <span className={`${estilos.badge} ${colorEstado[creditoDetalle.estado]}`}>
                  {etiquetaEstado[creditoDetalle.estado]}
                </span>
              </div>
              <div><span>Fecha creación</span><strong>{formatearFecha(creditoDetalle.fechaCreacion)}</strong></div>
            </div>

            {creditoDetalle.pagos.length > 0 && (
              <>
                <h3 className={estilos.subtituloModal}>Historial de pagos</h3>
                <div className={estilos.tablaDetalle}>
                  <div className={`${estilos.filaDetalleModal} ${estilos.filaDetalleHead}`}>
                    <span>Fecha</span><span>Monto</span><span>Observación</span>
                  </div>
                  {creditoDetalle.pagos.map((p: PagoCredito) => (
                    <div className={estilos.filaDetalleModal} key={p.id}>
                      <span>{formatearFecha(p.fecha)}</span>
                      <span>{fmt.format(p.monto)}</span>
                      <span>{p.observacion ?? '—'}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

    </div>
  )
}
