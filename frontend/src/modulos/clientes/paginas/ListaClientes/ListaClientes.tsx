import { useState, useMemo, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../../hooks/useAuth'
import { usePermiso } from '../../../../hooks/usePermiso'
import { RUTAS } from '../../../../constantes/rutas'
import { useNotificacion } from '../../../../hooks/useNotificacion'
import { usePaginacion } from '../../../../hooks/usePaginacion'
import { RolUsuario } from '../../../../constantes/roles'
import { EstadoCredito } from '../../../../tipos/credito.tipos'
import type { Cliente } from '../../../../tipos/cliente.tipos'
import type { Credito } from '../../../../tipos/credito.tipos'
import * as clienteServicio from '../../../../servicios/cliente.servicio'
import { Icono } from '../../../../componentes/comunes/Icono/Icono'
import { Modal } from '../../../../componentes/comunes/Modal/Modal'
import { Paginacion } from '../../../../componentes/comunes/Paginacion/Paginacion'
import { useColecciones } from '../../../../hooks/useColecciones'
import { mensajeError } from '../../../../servicios/http'
import { AbonoCliente } from '../../../../componentes/creditos/AbonoCliente/AbonoCliente'
import estilos from './ListaClientes.module.css'

/* ------------------------------------------------------------------ */
const fmt = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })

function formatearFecha(iso: string) {
  return new Intl.DateTimeFormat('es-EC', {
    day: '2-digit', month: 'short', year: 'numeric',
  }).format(new Date(iso))
}

function iniciales(nombre: string) {
  return nombre.split(' ').slice(0, 2).map(p => p[0]).join('').toUpperCase()
}

/* ---- Estado calculado del cliente ---- */
type EstadoCliente = 'Activo' | 'Atrasado' | 'Bloqueado'

function calcularEstado(cliente: Cliente, creditosCliente: Credito[]): EstadoCliente {
  if (cliente.bloqueado) return 'Bloqueado'
  if (creditosCliente.some(c => c.estado === EstadoCredito.Vencido)) return 'Atrasado'
  return 'Activo'
}

type OrdenCliente = 'nombre-asc' | 'nombre-desc' | 'deuda-mayor' | 'deuda-menor'

export function ListaClientes() {
  const { usuario }             = useAuth()
  const { mostrarNotificacion } = useNotificacion()
  const esAdmin = usuario?.rol === RolUsuario.Administrador
  const navegar = useNavigate()
  const puedeCrear = usePermiso('clientes', 'crear')

  /* ---- Datos desde la API ---- */
  const datos = useColecciones(['clientes', 'creditos', 'ventas'])
  const [clientes, setClientes] = useState<Cliente[]>([])
  useEffect(() => setClientes(datos.clientes), [datos.clientes])
  const [clienteAbono, setClienteAbono] = useState<Cliente | null>(null)

  /* Mapas de acceso rápido */
  const creditosPorCliente = useMemo(() => {
    const mapa: Record<string, Credito[]> = {}
    datos.creditos.forEach(c => { (mapa[c.clienteId] ??= []).push(c) })
    return mapa
  }, [datos.creditos])

  const comprasPorCliente = useMemo(() => {
    const mapa: Record<string, number> = {}
    datos.ventas.forEach(v => { if (v.clienteId) mapa[v.clienteId] = (mapa[v.clienteId] ?? 0) + 1 })
    return mapa
  }, [datos.ventas])

  /* ---- Filtros ---- */
  const [busqueda, setBusqueda]         = useState('')
  const [estadoFiltro, setEstadoFiltro] = useState<EstadoCliente | 'todos'>('todos')
  const [montoDesde, setMontoDesde]     = useState('')
  const [montoHasta, setMontoHasta]     = useState('')
  const [orden, setOrden]               = useState<OrdenCliente>('nombre-asc')

  /* Saldo pendiente por cliente */
  const saldoPorCliente = useMemo(() => {
    const mapa: Record<string, number> = {}
    clientes.forEach(c => {
      const creditos = creditosPorCliente[c.id] ?? []
      mapa[c.id] = creditos.reduce((s, cr) => s + (cr.montoTotal - cr.montoPagado), 0)
    })
    return mapa
  }, [clientes, creditosPorCliente])

  const clientesFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    const desde = montoDesde !== '' ? parseFloat(montoDesde) : null
    const hasta = montoHasta !== '' ? parseFloat(montoHasta) : null

    return clientes
      .filter(c => {
        const matchBusqueda = !q ||
          c.nombre.toLowerCase().includes(q) ||
          c.cedula.includes(q) ||
          c.id.toLowerCase().includes(q)
        const estado = calcularEstado(c, creditosPorCliente[c.id] ?? [])
        const matchEstado = estadoFiltro === 'todos' || estado === estadoFiltro
        const saldo = saldoPorCliente[c.id] ?? 0
        const matchDesde = desde === null || saldo >= desde
        const matchHasta = hasta === null || saldo <= hasta
        return matchBusqueda && matchEstado && matchDesde && matchHasta
      })
      .sort((a, b) => {
        if (orden === 'nombre-asc')  return a.nombre.localeCompare(b.nombre)
        if (orden === 'nombre-desc') return b.nombre.localeCompare(a.nombre)
        if (orden === 'deuda-mayor') return (saldoPorCliente[b.id] ?? 0) - (saldoPorCliente[a.id] ?? 0)
        if (orden === 'deuda-menor') return (saldoPorCliente[a.id] ?? 0) - (saldoPorCliente[b.id] ?? 0)
        return 0
      })
  }, [clientes, busqueda, estadoFiltro, montoDesde, montoHasta, orden, saldoPorCliente, creditosPorCliente])

  /* ---- Paginación ---- */
  const paginacion = usePaginacion(clientesFiltrados, 10)

  /* ---- Métricas ---- */
  const totalClientes   = clientes.length
  const nuevosDelMes    = useMemo(() => {
    const ref = new Date()
    return clientes.filter(c => {
      const d = new Date(c.fechaRegistro)
      return d.getMonth() === ref.getMonth() && d.getFullYear() === ref.getFullYear()
    }).length
  }, [clientes])
  const creditosActivos = Object.values(creditosPorCliente)
    .flat()
    .filter(c => c.estado !== EstadoCredito.Pagado).length

  /* ---- Modal ver ---- */
  const [clienteDetalle, setClienteDetalle] = useState<Cliente | null>(null)

  /* ---- Modal editar ---- */
  const [clienteEditar, setClienteEditar] = useState<Cliente | null>(null)
  const [formEditar, setFormEditar] = useState({ nombre: '', telefono: '', correo: '' })
  const [erroresEditar, setErroresEditar] = useState<Record<string, string>>({})
  const [guardandoEditar, setGuardandoEditar] = useState(false)

  function abrirEditar(c: Cliente) {
    setClienteEditar(c)
    setFormEditar({ nombre: c.nombre, telefono: c.telefono, correo: c.correo })
    setErroresEditar({})
  }

  async function guardarEdicion() {
    const e: Record<string, string> = {}
    if (!formEditar.nombre.trim()) e.nombre = 'El nombre es obligatorio.'
    if (Object.keys(e).length > 0) { setErroresEditar(e); return }
    setGuardandoEditar(true)
    try {
      const actualizado = await clienteServicio.actualizar(clienteEditar!.id, {
        nombre:   formEditar.nombre.trim(),
        telefono: formEditar.telefono.trim(),
        correo:   formEditar.correo.trim(),
      })
      setClientes(prev => prev.map(c => c.id === actualizado.id ? actualizado : c))
      mostrarNotificacion('Cliente actualizado', 'exito')
      setClienteEditar(null)
    } catch (error) {
      mostrarNotificacion(mensajeError(error, 'No se pudo actualizar el cliente'), 'error')
    } finally {
      setGuardandoEditar(false)
    }
  }

  /* ---- Modal confirmar eliminar ---- */
  const [confirmarElim, setConfirmarElim] = useState<Cliente | null>(null)

  async function eliminarCliente(id: string) {
    const saldo = saldoPorCliente[id] ?? 0
    if (saldo > 0) {
      mostrarNotificacion('No se puede eliminar un cliente con deuda pendiente.', 'error')
      setConfirmarElim(null)
      return
    }
    try {
      await clienteServicio.eliminar(id)
      setClientes(prev => prev.filter(c => c.id !== id))
      mostrarNotificacion('Cliente eliminado', 'exito')
    } catch (error) {
      mostrarNotificacion(mensajeError(error, 'No se pudo eliminar el cliente'), 'error')
    } finally {
      setConfirmarElim(null)
    }
  }

  /* ---- Bloquear / desbloquear ---- */
  async function toggleBloqueo(cliente: Cliente) {
    try {
      const actualizado = cliente.bloqueado
        ? await clienteServicio.desbloquear(cliente.id)
        : await clienteServicio.bloquear(cliente.id)
      setClientes(prev => prev.map(c => c.id === actualizado.id ? actualizado : c))
      // Si el modal editar está abierto con este cliente, actualizar su estado también
      if (clienteEditar?.id === actualizado.id) {
        setClienteEditar(actualizado)
      }
      mostrarNotificacion(
        cliente.bloqueado ? 'Cliente desbloqueado' : 'Cliente bloqueado',
        'exito'
      )
    } catch {
      mostrarNotificacion('No se pudo cambiar el estado del cliente', 'error')
    }
  }

  const colorEstadoCliente: Record<EstadoCliente, string> = {
    Activo:   estilos.badgeActivo,
    Atrasado: estilos.badgeAtrasado,
    Bloqueado: estilos.badgeBloqueado,
  }

  /* ---------------------------------------------------------------- */
  return (
    <div className={estilos.pagina}>

      {/* Encabezado */}
      <div className={estilos.encabezado}>
        <div>
          <p className={estilos.eyebrow}>Principal / Clientes</p>
          <h1>Administración de Clientes</h1>
          <p className={estilos.subtitulo}>Gestiona la cartera de clientes, estados de crédito y perfiles.</p>
        </div>
        {puedeCrear && (
          <button type="button" className={estilos.botonPrimario}
            onClick={() => navegar(RUTAS.clientesNuevo)}>
            <Icono nombre="mas" tamano={14} /> Nuevo cliente
          </button>
        )}
      </div>

      {/* ---- Métricas ---- */}
      <section className={estilos.grillametrica} aria-label="Resumen de clientes">
        <article className={`${estilos.tarjeta} ${estilos.tarjetaVerde}`}>
          <div className={`${estilos.iconoTarjeta} ${estilos.iconoVerde}`}><Icono nombre="clientes" tamano={18} /></div>
          <span>Total clientes</span>
          <strong>{totalClientes}</strong>
        </article>
        <article className={`${estilos.tarjeta} ${estilos.tarjetaTeal}`}>
          <div className={`${estilos.iconoTarjeta} ${estilos.iconoTeal}`}><Icono nombre="mas" tamano={18} /></div>
          <span>Nuevos del mes</span>
          <strong>{nuevosDelMes}</strong>
        </article>
        <article className={`${estilos.tarjeta} ${estilos.tarjetaCoral}`}>
          <div className={`${estilos.iconoTarjeta} ${estilos.iconoCoral}`}><Icono nombre="creditos" tamano={18} /></div>
          <span>Créditos activos</span>
          <strong>{creditosActivos}</strong>
        </article>
      </section>

      {/* ---- Filtros ---- */}
      <div className={estilos.toolbar}>
        <label className={estilos.campoFiltro}>
          <span>Buscar</span>
          <input type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)}
            placeholder="Nombre, cédula o ID..." />
        </label>
        <label className={estilos.campoFiltro}>
          <span>Estado</span>
          <select value={estadoFiltro} onChange={e => setEstadoFiltro(e.target.value as EstadoCliente | 'todos')}>
            <option value="todos">Todos</option>
            <option value="Activo">Activo</option>
            <option value="Atrasado">Atrasado</option>
            <option value="Bloqueado">Bloqueado</option>
          </select>
        </label>
        <label className={estilos.campoFiltro}>
          <span>Saldo desde ($)</span>
          <input type="number" min="0" value={montoDesde} onChange={e => setMontoDesde(e.target.value)} placeholder="0.00" />
        </label>
        <label className={estilos.campoFiltro}>
          <span>Saldo hasta ($)</span>
          <input type="number" min="0" value={montoHasta} onChange={e => setMontoHasta(e.target.value)} placeholder="Sin límite" />
        </label>
        <label className={estilos.campoFiltro}>
          <span>Ordenar</span>
          <select value={orden} onChange={e => setOrden(e.target.value as OrdenCliente)}>
            <option value="nombre-asc">Nombre A-Z</option>
            <option value="nombre-desc">Nombre Z-A</option>
            <option value="deuda-mayor">Mayor deuda primero</option>
            <option value="deuda-menor">Menor deuda primero</option>
          </select>
        </label>
      </div>

      {/* ---- Tabla ---- */}
      <section className={estilos.panelTabla}>
        <div className={estilos.tablaScroll}>
          <div className={estilos.tablaInterna}>
            <div className={estilos.filaEncabezado}>
              <span>Fecha registro</span>
              <span>Cliente</span>
              <span>Contacto</span>
              <span className={estilos.derecha}>Saldo pendiente</span>
              <span className={estilos.centro}>Compras</span>
              <span className={estilos.centro}>Estado</span>
              <span className={estilos.centro}>Acciones</span>
            </div>

            {paginacion.datosPagina.length === 0 ? (
              <p className={estilos.vacio}>No hay clientes para los filtros seleccionados.</p>
            ) : (
              paginacion.datosPagina.map(cliente => {
                const creditos = creditosPorCliente[cliente.id] ?? []
                const estado   = calcularEstado(cliente, creditos)
                const saldo    = saldoPorCliente[cliente.id] ?? 0
                const compras  = comprasPorCliente[cliente.id] ?? 0
                return (
                  <div key={cliente.id} className={estilos.filaDetalle}>
                    <span className={estilos.fecha}>{formatearFecha(cliente.fechaRegistro)}</span>

                    {/* Avatar + nombre */}
                    <div className={estilos.celdaCliente}>
                      <div className={`${estilos.avatar} ${estado === 'Bloqueado' ? estilos.avatarBloqueado : ''}`}>
                        {iniciales(cliente.nombre)}
                      </div>
                      <div>
                        <strong>{cliente.nombre}</strong>
                        <small>ID: {cliente.id}</small>
                      </div>
                    </div>

                    <span className={estilos.correo}>{cliente.correo}</span>

                    <strong className={`${estilos.derecha} ${saldo > 0 ? estilos.saldoPendiente : ''}`}>
                      {fmt.format(saldo)}
                    </strong>

                    <span className={estilos.centro}>{compras}</span>

                    <div className={estilos.centro}>
                      <span className={`${estilos.badge} ${colorEstadoCliente[estado]}`}>{estado}</span>
                    </div>

                    <div className={`${estilos.acciones} ${estilos.centro}`}>
                      <button type="button" className={estilos.botonAccion} title="Ver detalle"
                        onClick={() => setClienteDetalle(cliente)}>
                        <Icono nombre="ojo" tamano={15} />
                      </button>
                      {saldo > 0 && (
                        <button type="button" className={`${estilos.botonAccion} ${estilos.botonAbonar}`}
                          title="Abonar a los créditos del cliente" aria-label="Abonar"
                          onClick={() => setClienteAbono(cliente)}>
                          <Icono nombre="creditos" tamano={15} />
                        </button>
                      )}
                      <button type="button" className={estilos.botonAccion} title="Editar"
                        onClick={() => abrirEditar(cliente)}>
                        <Icono nombre="editar" tamano={15} />
                      </button>
                      {esAdmin && (
                        <button
                          type="button"
                          className={`${estilos.botonAccion} ${estilos.botonEliminar}`}
                          title="Eliminar"
                          onClick={() => setConfirmarElim(cliente)}
                        >
                          <Icono nombre="eliminar" tamano={15} />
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
          total={clientesFiltrados.length}
          tamanoPagina={10}
          onIrAPagina={paginacion.irAPagina}
          onSiguiente={paginacion.paginaSiguiente}
          onAnterior={paginacion.paginaAnterior}
        />
      </section>

      {/* ---- Abono único del cliente ---- */}
      <AbonoCliente
        cliente={clienteAbono}
        creditos={clienteAbono ? creditosPorCliente[clienteAbono.id] ?? [] : []}
        onCerrar={() => setClienteAbono(null)}
        onRegistrado={() => { void datos.recargar() }}
      />

      {/* ---- Modal ver detalle ---- */}
      <Modal
        abierto={clienteDetalle !== null}
        titulo={clienteDetalle?.nombre ?? ''}
        onCerrar={() => setClienteDetalle(null)}
        ancho="mediano"
      >
        {clienteDetalle && (() => {
          const creditos = creditosPorCliente[clienteDetalle.id] ?? []
          const estado   = calcularEstado(clienteDetalle, creditos)
          const saldo    = saldoPorCliente[clienteDetalle.id] ?? 0
          return (
            <div className={estilos.detalleModal}>
              <div className={estilos.detalleGrid}>
                <div><span>Cédula</span><strong>{clienteDetalle.cedula}</strong></div>
                <div><span>Teléfono</span><strong>{clienteDetalle.telefono}</strong></div>
                <div><span>Correo</span><strong>{clienteDetalle.correo}</strong></div>
                <div><span>Fecha registro</span><strong>{formatearFecha(clienteDetalle.fechaRegistro)}</strong></div>
                <div><span>Estado</span>
                  <span className={`${estilos.badge} ${colorEstadoCliente[estado]}`}>{estado}</span>
                </div>
                <div><span>Saldo pendiente</span>
                  <strong className={saldo > 0 ? estilos.saldoPendiente : ''}>{fmt.format(saldo)}</strong>
                </div>
              </div>

              {creditos.length > 0 && (
                <>
                  <h3 className={estilos.subtituloModal}>Historial de créditos</h3>
                  <div className={estilos.tablaDetalle}>
                    <div className={`${estilos.filaDetalleModal} ${estilos.filaDetalleHead}`}>
                      <span>ID</span><span>Monto</span><span>Pagado</span><span>Saldo</span><span>Estado</span>
                    </div>
                    {creditos.map(cr => (
                      <div className={estilos.filaDetalleModal} key={cr.id}>
                        <span>{cr.id}</span>
                        <span>{fmt.format(cr.montoTotal)}</span>
                        <span>{fmt.format(cr.montoPagado)}</span>
                        <span>{fmt.format(cr.montoTotal - cr.montoPagado)}</span>
                        <span>{cr.estado}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )
        })()}
      </Modal>

      {/* ---- Modal editar ---- */}
      <Modal
        abierto={clienteEditar !== null}
        titulo={`Editar — ${clienteEditar?.nombre ?? ''}`}
        onCerrar={() => setClienteEditar(null)}
        ancho="pequeno"
      >
        {clienteEditar && (
          <div className={estilos.formEditar}>
            <div className={estilos.campo}>
              <label htmlFor="edit-nombre">Nombre <span className={estilos.requerido}>*</span></label>
              <input id="edit-nombre" type="text" value={formEditar.nombre}
                onChange={e => setFormEditar(f => ({ ...f, nombre: e.target.value }))}
                disabled={guardandoEditar} />
              {erroresEditar.nombre && <span className={estilos.mensajeError}>{erroresEditar.nombre}</span>}
            </div>
            <div className={estilos.campo}>
              <label htmlFor="edit-telefono">Teléfono</label>
              <input id="edit-telefono" type="tel" value={formEditar.telefono}
                onChange={e => setFormEditar(f => ({ ...f, telefono: e.target.value }))}
                disabled={guardandoEditar} />
            </div>
            <div className={estilos.campo}>
              <label htmlFor="edit-correo">Correo</label>
              <input id="edit-correo" type="email" value={formEditar.correo}
                onChange={e => setFormEditar(f => ({ ...f, correo: e.target.value }))}
                disabled={guardandoEditar} />
            </div>

            {/* Bloqueo — solo admin, dentro del modal editar */}
            {esAdmin && (
              <div className={estilos.seccionBloqueo}>
                <div className={estilos.infoBloqueo}>
                  <span>Estado de acceso a crédito</span>
                  <p className={estilos.descripcionBloqueo}>
                    {clienteEditar.bloqueado
                      ? 'El cliente está bloqueado y no puede realizar nuevas compras a crédito.'
                      : 'El cliente puede realizar compras a crédito normalmente.'}
                  </p>
                </div>
                <button
                  type="button"
                  className={clienteEditar.bloqueado ? estilos.botonDesbloquear : estilos.botonBloquear}
                  onClick={() => toggleBloqueo(clienteEditar)}
                  disabled={guardandoEditar}
                >
                  {clienteEditar.bloqueado ? 'Desbloquear cliente' : 'Bloquear cliente'}
                </button>
              </div>
            )}
            <div className={estilos.botonesConfirmar}>
              <button type="button" className={estilos.botonSecundario}
                onClick={() => setClienteEditar(null)} disabled={guardandoEditar}>Cancelar</button>
              <button type="button" className={estilos.botonPrimario}
                onClick={guardarEdicion} disabled={guardandoEditar}>
                {guardandoEditar ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ---- Modal confirmar eliminar ---- */}
      <Modal abierto={confirmarElim !== null} titulo="Confirmar eliminación"
        onCerrar={() => setConfirmarElim(null)} ancho="pequeno">
        {confirmarElim && (
          <div className={estilos.confirmarElim}>
            <p>¿Eliminar a <strong>{confirmarElim.nombre}</strong>?
              {(saldoPorCliente[confirmarElim.id] ?? 0) > 0
                ? ' Este cliente tiene deuda pendiente y no puede ser eliminado.'
                : ' Esta acción no se puede deshacer.'}
            </p>
            <div className={estilos.botonesConfirmar}>
              <button type="button" className={estilos.botonSecundario}
                onClick={() => setConfirmarElim(null)}>Cancelar</button>
              <button type="button" className={estilos.botonPeligro}
                onClick={() => eliminarCliente(confirmarElim.id)}
                disabled={(saldoPorCliente[confirmarElim.id] ?? 0) > 0}>
                Eliminar
              </button>
            </div>
          </div>
        )}
      </Modal>

    </div>
  )
}
