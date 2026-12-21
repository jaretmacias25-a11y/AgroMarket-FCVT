import { useState, useMemo, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../../hooks/useAuth'
import { usePermiso } from '../../../../hooks/usePermiso'
import { useNotificacion } from '../../../../hooks/useNotificacion'
import { useFiltroFecha, fechaReferenciaISO, estaEnPeriodo } from '../../../../hooks/useFiltroFecha'
import { usePaginacion } from '../../../../hooks/usePaginacion'
import { RolUsuario } from '../../../../constantes/roles'
import { RUTAS } from '../../../../constantes/rutas'
import { EstadoCompra } from '../../../../tipos/compra.tipos'
import type { Compra } from '../../../../tipos/compra.tipos'
import type { Producto } from '../../../../tipos/producto.tipos'
import type { Proveedor } from '../../../../tipos/proveedor.tipos'
import * as compraServicio from '../../../../servicios/compra.servicio'
import { Icono } from '../../../../componentes/comunes/Icono/Icono'
import { Modal } from '../../../../componentes/comunes/Modal/Modal'
import { FiltroPeriodo } from '../../../../componentes/comunes/FiltroPeriodo/FiltroPeriodo'
import { Paginacion } from '../../../../componentes/comunes/Paginacion/Paginacion'
import { useColecciones } from '../../../../hooks/useColecciones'
import { mensajeError } from '../../../../servicios/http'
import estilos from './ListaCompras.module.css'

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
const fmt = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })

function formatearFecha(iso: string | null | undefined) {
  if (!iso) return '—'
  const fecha = new Date(iso)
  if (isNaN(fecha.getTime())) return '—'
  return new Intl.DateTimeFormat('es-EC', {
    day: '2-digit', month: 'short', year: 'numeric',
  }).format(fecha)
}

const etiquetaEstado: Record<EstadoCompra, string> = {
  [EstadoCompra.Pendiente]:  'Pendiente',
  [EstadoCompra.Entregado]:  'Entregado',
  [EstadoCompra.Cancelado]:  'Cancelado',
}

// Transiciones que acepta el backend (CU-07): Pendiente -> Entregado | Cancelado, Entregado -> Cancelado
const transicionesPermitidas: Record<EstadoCompra, EstadoCompra[]> = {
  [EstadoCompra.Pendiente]: [EstadoCompra.Pendiente, EstadoCompra.Entregado, EstadoCompra.Cancelado],
  [EstadoCompra.Entregado]: [EstadoCompra.Entregado, EstadoCompra.Cancelado],
  [EstadoCompra.Cancelado]: [EstadoCompra.Cancelado],
}

const colorEstado: Record<EstadoCompra, string> = {
  [EstadoCompra.Pendiente]: estilos.badgePendiente,
  [EstadoCompra.Entregado]: estilos.badgeEntregado,
  [EstadoCompra.Cancelado]: estilos.badgeCancelado,
}

/* ------------------------------------------------------------------ */
/*  Componente principal                                               */
/* ------------------------------------------------------------------ */
export function ListaCompras() {
  const { usuario }             = useAuth()
  const navegar                 = useNavigate()
  const { mostrarNotificacion } = useNotificacion()
  const puedeCrear    = usePermiso('compras', 'crear')
  const puedeCambiarEstado = usePermiso('compras', 'cambiarEstado')
  const puedeEditar   = usePermiso('compras', 'editar')
  const puedeEliminar = usePermiso('compras', 'eliminar')
  const esAdmin       = usuario?.rol === RolUsuario.Administrador

  /* ---- Datos desde la API ---- */
  const datos = useColecciones(['compras', 'productos', 'proveedores'])
  const [compras, setCompras] = useState<Compra[]>([])
  useEffect(() => setCompras(datos.compras), [datos.compras])

  /* Mapas de acceso rápido */
  const productoPorId: Record<string, Producto> = useMemo(
    () => Object.fromEntries(datos.productos.map(p => [p.id, p])), [datos.productos])
  const proveedorPorId: Record<string, Proveedor> = useMemo(
    () => Object.fromEntries(datos.proveedores.map(p => [p.id, p])), [datos.proveedores])

  /* ---- Filtro de período ---- */
  const { filtroEstado, setFiltroEstado, datosFiltrados: _comprasPeriodo } =
    useFiltroFecha(compras as unknown as Record<string, unknown>[], 'fecha', 'mes')
  const comprasPeriodo = _comprasPeriodo as unknown as Compra[]

  /* ---- Filtros adicionales ---- */
  const [busqueda, setBusqueda]           = useState('')
  const [estadoFiltro, setEstadoFiltro]   = useState<EstadoCompra | 'todos'>('todos')

  const comprasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return comprasPeriodo.filter(c => {
      const proveedor = proveedorPorId[c.proveedorId]?.nombre ?? ''
      const productos = c.detalles.map(d => 
        (d.productoId ? productoPorId[d.productoId]?.nombre : null) ?? d.nombreProducto ?? ''
      ).join(' ')
      const matchBusqueda = !q ||
        proveedor.toLowerCase().includes(q) ||
        productos.toLowerCase().includes(q)
      const matchEstado = estadoFiltro === 'todos' || c.estado === estadoFiltro
      return matchBusqueda && matchEstado
    })
  }, [comprasPeriodo, busqueda, estadoFiltro, proveedorPorId, productoPorId])

  /* ---- Paginación ---- */
  const paginacion = usePaginacion(comprasFiltradas, 10)

  /* ---- Métricas ---- */
  const fechaRef = fechaReferenciaISO(compras as unknown as Record<string, unknown>[], 'fecha')
  // Las compras canceladas no cuentan: no se pagaron ni ingresaron al inventario
  const comprasMes = useMemo(() =>
    compras.filter(c => c.estado !== EstadoCompra.Cancelado && estaEnPeriodo(c.fecha, 'mes', fechaRef, fechaRef)),
    [compras, fechaRef]
  )
  const totalComprasMes     = comprasMes.reduce((s, c) => s + c.total, 0)
  const cantidadComprasMes  = comprasMes.length
  const proveedoresActivos  = new Set(compras.map(c => c.proveedorId)).size
  const pedidosPendientes   = compras.filter(c =>
    c.estado === EstadoCompra.Pendiente
  ).length

  /* ---- Modal de detalle ---- */
  const [compraDetalle, setCompraDetalle]   = useState<Compra | null>(null)
  const [confirmarElim, setConfirmarElim]   = useState<Compra | null>(null)

  /* ---- Cambiar estado ---- */
  async function cambiarEstado(id: string, estado: EstadoCompra) {
    try {
      const actualizada = await compraServicio.cambiarEstado(id, estado)
      setCompras(prev => prev.map(c => c.id === id ? actualizada : c))
      mostrarNotificacion(
        estado === EstadoCompra.Entregado
          ? 'Compra entregada: el stock se actualizó en el inventario'
          : `Estado actualizado a "${etiquetaEstado[estado]}"`,
        'exito',
      )
    } catch (error) {
      mostrarNotificacion(mensajeError(error, 'No se pudo actualizar el estado'), 'error')
    }
  }

  /* ---- Eliminar ---- */
  async function eliminarCompra(id: string) {
    try {
      const cancelada = await compraServicio.eliminar(id).then(() => compraServicio.obtenerPorId(id))
      setCompras(prev => prev.map(c => c.id === id ? cancelada : c))
      mostrarNotificacion('Compra cancelada', 'exito')
    } catch (error) {
      mostrarNotificacion(mensajeError(error, 'No se pudo cancelar la compra'), 'error')
    } finally {
      setConfirmarElim(null)
    }
  }

  /* ---- Exportar CSV ---- */
  function exportarCSV() {
    const filas = [
      ['ID', 'Proveedor', 'Producto', 'Cantidad', 'Precio unitario', 'Total', 'Estado', 'Fecha compra', 'Fecha entrega'],
      ...comprasFiltradas.flatMap(c => {
        const proveedor = proveedorPorId[c.proveedorId]?.nombre ?? c.proveedorId
        return c.detalles.map((d, i) => [
          i === 0 ? c.id : '',
          i === 0 ? proveedor : '',
          (d.productoId ? productoPorId[d.productoId]?.nombre : null) ?? d.nombreProducto ?? d.productoId ?? '',
          String(d.cantidad),
          fmt.format(d.precioCompra),
          i === 0 ? fmt.format(c.total) : '',
          i === 0 ? etiquetaEstado[c.estado] : '',
          i === 0 ? formatearFecha(c.fecha) : '',
          i === 0 ? formatearFecha(c.fechaEntrega) : '',
        ])
      })
    ]
    const csv = filas.map(f => f.map(v => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = 'compras.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  /* ---------------------------------------------------------------- */
  return (
    <div className={estilos.pagina}>

      {/* Encabezado */}
      <div className={estilos.encabezado}>
        <div>
          <p className={estilos.eyebrow}>Principal / Compras</p>
          <h1>Registro de Compras</h1>
        </div>
        <div className={estilos.accionesEncabezado}>
          <button type="button" className={estilos.botonSecundario} onClick={exportarCSV}>
            <Icono nombre="descargar" tamano={14} /> Exportar
          </button>
          {puedeCrear && (
            <button type="button" className={estilos.botonPrimario} onClick={() => navegar(RUTAS.comprasNueva)}>
              <Icono nombre="mas" tamano={14} /> Registrar compra
            </button>
          )}
        </div>
      </div>

      {/* ---- Métricas ---- */}
      <section className={estilos.grillametrica} aria-label="Resumen de compras">
        <article className={`${estilos.tarjeta} ${estilos.tarjetaVerde}`}>
          <div className={`${estilos.iconoTarjeta} ${estilos.iconoVerde}`}>
            <Icono nombre="compras" tamano={18} />
          </div>
          <span>Total compras del mes</span>
          <p>
            {esAdmin
              ? fmt.format(totalComprasMes)
              : `${cantidadComprasMes} compras`
            }
          </p>
        </article>
        <article className={`${estilos.tarjeta} ${estilos.tarjetaTeal}`}>
          <div className={`${estilos.iconoTarjeta} ${estilos.iconoTeal}`}>
            <Icono nombre="proveedores" tamano={18} />
          </div>
          <span>Proveedores activos</span>
          <p>{proveedoresActivos}</p>
        </article>
        <article className={`${estilos.tarjeta} ${estilos.tarjetaCoral}`}>
          <div className={`${estilos.iconoTarjeta} ${estilos.iconoCoral}`}>
            <Icono nombre="alertas" tamano={18} />
          </div>
          <span>Pedidos pendientes</span>
          <p>{pedidosPendientes}</p>
        </article>
      </section>

      {/* ---- Filtros ---- */}
      <div className={estilos.toolbar}>
        {/* Buscador */}
        <label className={estilos.campoFiltro}>
          <span>Producto o proveedor</span>
          <input
            type="search"
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            placeholder="Buscar..."
          />
        </label>

        {/* Filtro de período */}
        <FiltroPeriodo estado={filtroEstado} onChange={setFiltroEstado} />

        {/* Filtro de estado */}
        <label className={estilos.campoFiltro}>
          <span>Estado</span>
          <select value={estadoFiltro} onChange={e => setEstadoFiltro(e.target.value as EstadoCompra | 'todos')}>
            <option value="todos">Todos los estados</option>
            <option value={EstadoCompra.Pendiente}>Pendiente</option>
            <option value={EstadoCompra.Entregado}>Entregado</option>
            <option value={EstadoCompra.Cancelado}>Cancelado</option>
          </select>
        </label>
      </div>

      {/* ---- Tabla ---- */}
      <section className={estilos.panelTabla}>
        <div className={estilos.tablaScroll}>
          <div className={estilos.tablaInterna}>

            {/* Encabezado */}
            <div className={estilos.filaEncabezado}>
              <span>Producto</span>
              <span>Proveedor</span>
              <span className={estilos.centro}>Cantidad</span>
              <span className={estilos.derecha}>Precio unit.</span>
              <span className={estilos.derecha}>Subtotal</span>
              <span className={estilos.derecha}>Total compra</span>
              <span className={estilos.centro}>Estado</span>
              <span>Fecha compra</span>
              <span>Fecha entrega</span>
              <span className={estilos.centro}>Acciones</span>
            </div>

            {paginacion.datosPagina.length === 0 ? (
              <p className={estilos.vacio}>No hay compras para los filtros seleccionados.</p>
            ) : (
              paginacion.datosPagina.map(compra => {
                const proveedor = proveedorPorId[compra.proveedorId]?.nombre ?? compra.proveedorId
                return (
                  <div className={estilos.grupoCompra} key={compra.id}>
                    {compra.detalles.map((detalle, idx) => {
                      const producto  = detalle.productoId ? productoPorId[detalle.productoId] : undefined
                      const esPrimera = idx === 0
                      const esUltima  = idx === compra.detalles.length - 1
                      return (
                        <div
                          key={detalle.id}
                          className={`${estilos.filaDetalle} ${esPrimera ? estilos.filaPrimera : estilos.filaSecundaria} ${esUltima ? estilos.filaUltima : ''}`}
                        >
                          {/* Producto — usa nombreProducto del detalle si el producto no está en inventario */}
                          <span className={estilos.nombreProducto}>
                            {producto?.nombre ?? detalle.nombreProducto ?? detalle.productoId}
                          </span>

                          {/* Proveedor — solo primera fila */}
                          <span className={!esPrimera ? estilos.celdaVacia : ''}>
                            {esPrimera ? proveedor : ''}
                          </span>

                          {/* Cantidad */}
                          <span className={estilos.centro}>{detalle.cantidad}</span>

                          {/* Precio unitario */}
                          <span className={estilos.derecha}>{fmt.format(detalle.precioCompra)}</span>

                          {/* Subtotal por fila — calculado dinámicamente */}
                          <span className={estilos.derecha}>
                            {fmt.format(detalle.cantidad * detalle.precioCompra)}
                          </span>

                          {/* Total de la compra — solo primera fila */}
                          <strong className={`${estilos.derecha} ${!esPrimera ? estilos.celdaVacia : ''}`}>
                            {esPrimera ? fmt.format(compra.total) : ''}
                          </strong>

                          {/* Estado con selector — solo primera fila */}
                          <div className={`${estilos.centro} ${!esPrimera ? estilos.celdaVacia : ''}`}>
                            {esPrimera && (
                              puedeCambiarEstado && compra.estado !== EstadoCompra.Cancelado ? (
                                <select
                                  className={`${estilos.selectorEstado} ${colorEstado[compra.estado]}`}
                                  value={compra.estado}
                                  onChange={e => cambiarEstado(compra.id, e.target.value as EstadoCompra)}
                                >
                                  {transicionesPermitidas[compra.estado].map(est => (
                                    <option key={est} value={est}>{etiquetaEstado[est]}</option>
                                  ))}
                                </select>
                              ) : (
                                <span className={`${estilos.badge} ${colorEstado[compra.estado]}`}>
                                  {etiquetaEstado[compra.estado]}
                                </span>
                              )
                            )}
                          </div>

                          {/* Fecha compra — solo primera fila */}
                          <span className={`${estilos.fecha} ${!esPrimera ? estilos.celdaVacia : ''}`}>
                            {esPrimera ? formatearFecha(compra.fecha) : ''}
                          </span>

                          {/* Fecha entrega — solo primera fila */}
                          <span className={`${estilos.fecha} ${!esPrimera ? estilos.celdaVacia : ''}`}>
                            {esPrimera ? formatearFecha(compra.fechaEntrega) : ''}
                          </span>

                          {/* Acciones — solo primera fila */}
                          <div className={`${estilos.acciones} ${estilos.centro} ${!esPrimera ? estilos.celdaVacia : ''}`}>
                            {esPrimera && (
                              <>
                                <button
                                  type="button"
                                  className={estilos.botonAccion}
                                  title="Ver detalle"
                                  onClick={() => setCompraDetalle(compra)}
                                >
                                  <Icono nombre="ojo" tamano={15} />
                                </button>
                                {puedeEditar && compra.estado === EstadoCompra.Pendiente && (
                                  <button
                                    type="button"
                                    className={estilos.botonAccion}
                                    title="Editar"
                                    onClick={() => navegar(RUTAS.comprasEditar(compra.id))}
                                  >
                                    <Icono nombre="editar" tamano={15} />
                                  </button>
                                )}
                                {puedeEliminar && esAdmin && compra.estado !== EstadoCompra.Cancelado && (
                                  <button
                                    type="button"
                                    className={`${estilos.botonAccion} ${estilos.botonEliminar}`}
                                    title="Cancelar compra"
                                    onClick={() => setConfirmarElim(compra)}
                                  >
                                    <Icono nombre="eliminar" tamano={15} />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )
              })
            )}

          </div>
        </div>

        <Paginacion
          pagina={paginacion.pagina}
          totalPaginas={paginacion.totalPaginas}
          total={comprasFiltradas.length}
          tamanoPagina={10}
          onIrAPagina={paginacion.irAPagina}
          onSiguiente={paginacion.paginaSiguiente}
          onAnterior={paginacion.paginaAnterior}
        />
      </section>

      {/* ---- Modal detalle ---- */}
      <Modal
        abierto={compraDetalle !== null}
        titulo={compraDetalle ? `Detalle de compra — ${compraDetalle.id}` : ''}
        onCerrar={() => setCompraDetalle(null)}
        ancho="mediano"
      >
        {compraDetalle && (
          <div className={estilos.detalleModal}>
            <div className={estilos.detalleGrid}>
              <div><span>Fecha compra</span><strong>{formatearFecha(compraDetalle.fecha)}</strong></div>
              <div><span>Fecha entrega</span><strong>{formatearFecha(compraDetalle.fechaEntrega)}</strong></div>
              <div><span>Proveedor</span><strong>{proveedorPorId[compraDetalle.proveedorId]?.nombre ?? compraDetalle.proveedorId}</strong></div>
              <div><span>Total</span><strong>{fmt.format(compraDetalle.total)}</strong></div>
              <div><span>Estado</span>
                <span className={`${estilos.badge} ${colorEstado[compraDetalle.estado]}`}>
                  {etiquetaEstado[compraDetalle.estado]}
                </span>
              </div>
            </div>
            <h3>Productos</h3>
            <div className={estilos.tablaDetalle}>
              <div className={`${estilos.filaDetalleModal} ${estilos.filaDetalleHead}`}>
                <span>Producto</span><span>Cantidad</span><span>Precio unit.</span><span>Subtotal</span>
              </div>
              {compraDetalle.detalles.map(d => (
                <div className={estilos.filaDetalleModal} key={d.id}>
                  <span>{productoPorId[d.productoId ?? '']?.nombre ?? d.nombreProducto ?? d.productoId}</span>
                  <span>{d.cantidad}</span>
                  <span>{fmt.format(d.precioCompra)}</span>
                  <span>{fmt.format(d.cantidad * d.precioCompra)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* ---- Modal confirmar eliminar ---- */}
      <Modal
        abierto={confirmarElim !== null}
        titulo="Cancelar compra"
        onCerrar={() => setConfirmarElim(null)}
        ancho="pequeno"
      >
        {confirmarElim && (
          <div className={estilos.confirmarElim}>
            <p>
              ¿Cancelar la compra del {formatearFecha(confirmarElim.fecha)} a{' '}
              <strong>{proveedorPorId[confirmarElim.proveedorId]?.nombre ?? 'proveedor'}</strong>?
              {confirmarElim.estado === EstadoCompra.Entregado && ' La mercadería ingresada se descontará del inventario.'}
            </p>
            <div className={estilos.botonesConfirmar}>
              <button type="button" className={estilos.botonSecundario} onClick={() => setConfirmarElim(null)}>Volver</button>
              <button type="button" className={estilos.botonPeligro} onClick={() => eliminarCompra(confirmarElim.id)}>Cancelar compra</button>
            </div>
          </div>
        )}
      </Modal>

    </div>
  )
}
