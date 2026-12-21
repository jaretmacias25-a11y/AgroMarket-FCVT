import { useState, useEffect, useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useNotificacion } from '../../../../hooks/useNotificacion'
import { RUTAS } from '../../../../constantes/rutas'
import type { Proveedor } from '../../../../tipos/proveedor.tipos'
import type { Producto } from '../../../../tipos/producto.tipos'
import * as compraServicio from '../../../../servicios/compra.servicio'
import * as proveedorServicio from '../../../../servicios/proveedor.servicio'
import * as productoServicio from '../../../../servicios/producto.servicio'
import { Icono } from '../../../../componentes/comunes/Icono/Icono'
import { mensajeError } from '../../../../servicios/http'
import estilos from './NuevaCompra.module.css'

/* ------------------------------------------------------------------ */
/*  Tipos locales                                                       */
/* ------------------------------------------------------------------ */

// Línea de detalle dentro del formulario
interface LineaCompra {
  uid: string           // clave React interna (no se envía al backend)
  nombreProducto: string
  productoId: string | null   // null si es producto nuevo no en inventario
  cantidad: string            // string para el input
  precioUnitario: string      // string para el input
}

interface ErroresLinea {
  nombreProducto?: string
  cantidad?: string
  precioUnitario?: string
}

interface ErroresFormulario {
  proveedorId?: string
  fechaEntrega?: string
  lineas?: ErroresLinea[]
  general?: string
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                             */
/* ------------------------------------------------------------------ */
function ahoraLocal(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}

function soloFecha(iso: string): string {
  return iso.slice(0, 10)
}

function nuevaLinea(): LineaCompra {
  return {
    uid:             crypto.randomUUID(),
    nombreProducto:  '',
    productoId:      null,
    cantidad:        '',
    precioUnitario:  '',
  }
}

const fmt = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })

/* ------------------------------------------------------------------ */
/*  Validación                                                          */
/* ------------------------------------------------------------------ */
function validar(
  proveedorId: string,
  fechaEntrega: string,
  lineas: LineaCompra[],
): ErroresFormulario {
  const e: ErroresFormulario = {}

  if (!proveedorId) e.proveedorId = 'Selecciona un proveedor.'
  if (!fechaEntrega) e.fechaEntrega = 'La fecha de entrega es obligatoria.'

  const erroresLineas: ErroresLinea[] = lineas.map(l => {
    const el: ErroresLinea = {}
    if (!l.nombreProducto.trim()) el.nombreProducto = 'El nombre es obligatorio.'
    const cant = parseInt(l.cantidad, 10)
    if (!l.cantidad || isNaN(cant) || cant < 1) el.cantidad = 'Debe ser ≥ 1.'
    const precio = parseFloat(l.precioUnitario)
    if (!l.precioUnitario || isNaN(precio) || precio <= 0) el.precioUnitario = 'Debe ser > 0.'
    return el
  })

  if (erroresLineas.some(el => Object.keys(el).length > 0)) {
    e.lineas = erroresLineas
  }

  return e
}

/* ------------------------------------------------------------------ */
/*  Componente principal                                               */
/* ------------------------------------------------------------------ */
export function NuevaCompra() {
  const { id }                  = useParams<{ id: string }>()
  const modoEdicion             = !!id
  const navegar                 = useNavigate()
  const { mostrarNotificacion } = useNotificacion()

  /* ---- Datos maestros ---- */
  const [proveedores, setProveedores]   = useState<Proveedor[]>([])
  const [todosProductos, setTodosProductos] = useState<Producto[]>([])

  useEffect(() => {
    Promise.all([
      proveedorServicio.obtenerTodos(),
      productoServicio.obtenerTodos(),
    ]).then(([provs, prods]) => {
      setProveedores(provs)
      setTodosProductos(prods)
    })
  }, [])

  /* ---- Campos del formulario ---- */
  const [proveedorId, setProveedorId]     = useState('')
  const [proveedorOriginal, setProveedorOriginal] = useState('')
  const [fechaRegistro, setFechaRegistro] = useState(ahoraLocal())
  const [fechaEntrega, setFechaEntrega]   = useState('')
  const [lineas, setLineas]               = useState<LineaCompra[]>([nuevaLinea()])

  /* ---- Actualizar fecha en tiempo real (cada minuto) ---- */
  useEffect(() => {
    if (modoEdicion) return // En edición no actualizar la fecha automáticamente
    const intervalo = setInterval(() => setFechaRegistro(ahoraLocal()), 60_000)
    return () => clearInterval(intervalo)
  }, [modoEdicion])

  /* ---- Estado de UI ---- */
  const [errores, setErrores]           = useState<ErroresFormulario>({})
  const [guardando, setGuardando]       = useState(false)
  const [cargandoEdicion, setCargandoEdicion] = useState(modoEdicion)

  /* ---- Autocompletado por producto ---- */
  // Para cada línea: sugerencias del inventario basadas en el nombre escrito
  const [sugerenciasAbiertas, setSugerenciasAbiertas] = useState<Record<string, boolean>>({})

  function sugerenciasParaLinea(nombre: string): Producto[] {
    const q = nombre.trim().toLowerCase()
    if (q.length < 2) return []
    return todosProductos.filter(p =>
      p.nombre.toLowerCase().includes(q)
    ).slice(0, 5)
  }

  /* ---- Carga en modo edición ---- */
  useEffect(() => {
    if (!modoEdicion || !id) return

    async function cargar() {
      try {
        const compra = await compraServicio.obtenerPorId(id!)
        setProveedorId(compra.proveedorId)
        setProveedorOriginal(compra.proveedorId)
        setFechaRegistro(compra.fecha ? new Date(compra.fecha).toISOString().slice(0, 16) : ahoraLocal())
        setFechaEntrega(soloFecha(compra.fechaEntrega))
        setLineas(
          compra.detalles.map(d => ({
            uid:            crypto.randomUUID(),
            nombreProducto: d.nombreProducto,
            productoId:     d.productoId,
            cantidad:       String(d.cantidad),
            precioUnitario: String(d.precioCompra),
          }))
        )
      } catch {
        mostrarNotificacion('No se pudo cargar la compra', 'error')
        navegar(RUTAS.compras)
      } finally {
        setCargandoEdicion(false)
      }
    }

    cargar()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, modoEdicion])

  /* ---- Operaciones sobre líneas ---- */
  function agregarLinea() {
    setLineas(prev => [...prev, nuevaLinea()])
  }

  function quitarLinea(uid: string) {
    setLineas(prev => prev.filter(l => l.uid !== uid))
  }

  function actualizarLinea<K extends keyof LineaCompra>(uid: string, campo: K, valor: LineaCompra[K]) {
    setLineas(prev => prev.map(l => l.uid === uid ? { ...l, [campo]: valor } : l))
    // Limpiar error del campo al escribir
    if (errores.lineas) {
      setErrores(prev => ({ ...prev, lineas: undefined }))
    }
  }

  function seleccionarProductoEnLinea(uid: string, producto: Producto) {
    setLineas(prev => prev.map(l =>
      l.uid === uid
        ? {
            ...l,
            nombreProducto: producto.nombre,
            productoId:     producto.id,
            precioUnitario: String(producto.precioCompra),
          }
        : l
    ))
    setSugerenciasAbiertas(prev => ({ ...prev, [uid]: false }))
  }

  /* ---- Total calculado ---- */
  const totalCompra = useMemo(() =>
    lineas.reduce((suma, l) => {
      const cant   = parseInt(l.cantidad, 10) || 0
      const precio = parseFloat(l.precioUnitario) || 0
      return suma + cant * precio
    }, 0),
    [lineas]
  )

  /* ---- Envío ---- */
  async function confirmarCompra() {
    const nuevosErrores = validar(proveedorId, fechaEntrega, lineas)
    if (Object.keys(nuevosErrores).length > 0) {
      setErrores(nuevosErrores)
      return
    }

    setGuardando(true)
    try {
      const detalles = lineas.map((l, i) => ({
        id:             `dc-temp-${i}`,
        compraId:       id ?? '',
        nombreProducto: l.nombreProducto.trim(),
        codigoBarras:   '',
        productoId:     l.productoId,
        cantidad:       parseInt(l.cantidad, 10),
        precioCompra:   parseFloat(l.precioUnitario),
      }))

      if (modoEdicion && id) {
        await compraServicio.actualizar(id, {
          proveedorId,
          fechaEntrega:  new Date(fechaEntrega).toISOString(),
          total:         totalCompra,
          detalles,
        })
        mostrarNotificacion('Compra actualizada correctamente', 'exito')
      } else {
        await compraServicio.crear({
          proveedorId,
          fechaEntrega:  new Date(fechaEntrega).toISOString(),
          total:         totalCompra,
          detalles,
        })
        mostrarNotificacion('Compra registrada correctamente', 'exito')
      }

      navegar(RUTAS.compras)
    } catch (error) {
      mostrarNotificacion(mensajeError(error, 'No se pudo guardar la compra'), 'error')
    } finally {
      setGuardando(false)
    }
  }

  /* ---------------------------------------------------------------- */
  /*  RENDER                                                           */
  /* ---------------------------------------------------------------- */

  if (cargandoEdicion) {
    return (
      <div className={estilos.pagina}>
        <div className={estilos.encabezado}>
          <p className={estilos.eyebrow}>Compras / Editar compra</p>
          <h1>Cargando compra...</h1>
        </div>
      </div>
    )
  }

  return (
    <div className={estilos.pagina}>

      {/* ---- Encabezado ---- */}
      <div className={estilos.encabezado}>
        <div>
          <p className={estilos.eyebrow}>
            Compras / {modoEdicion ? 'Editar compra' : 'Nueva compra'}
          </p>
          <h1>{modoEdicion ? 'Editar compra' : 'Registrar compra'}</h1>
        </div>
        <button
          type="button"
          className={estilos.botonSecundario}
          onClick={() => navegar(RUTAS.compras)}
          disabled={guardando}
        >
          Cancelar
        </button>
      </div>

      {/* ---- Sección: Proveedor y fechas ---- */}
      <section className={estilos.seccion}>
        <h2 className={estilos.tituloSeccion}>Proveedor y fechas</h2>

        <div className={estilos.grilla3}>

          {/* Proveedor */}
          <div className={estilos.campo} data-error={errores.proveedorId ? true : undefined}>
            <label htmlFor="proveedor">
              Proveedor <span className={estilos.requerido}>*</span>
            </label>
            <select
              id="proveedor"
              value={proveedorId}
              onChange={e => { setProveedorId(e.target.value); setErrores(prev => ({ ...prev, proveedorId: undefined })) }}
              disabled={guardando}
            >
              <option value="">Selecciona un proveedor</option>
              {/* Los inactivos no se ofrecen; al editar se conserva el proveedor que ya tenía la compra */}
              {proveedores.filter(p => p.activo || p.id === proveedorOriginal).map(p => (
                <option key={p.id} value={p.id}>
                  {p.nombre}{!p.activo ? ' (inactivo)' : ''}
                </option>
              ))}
            </select>
            {errores.proveedorId && (
              <span className={estilos.error} role="alert">{errores.proveedorId}</span>
            )}
          </div>

          {/* Fecha de registro (automática, solo lectura) */}
          <div className={estilos.campo}>
            <label htmlFor="fechaRegistro">
              Fecha de registro <span className={estilos.etiquetaAuto}>(automática)</span>
            </label>
            <input
              id="fechaRegistro"
              type="datetime-local"
              value={fechaRegistro}
              readOnly
              disabled
            />
          </div>

          {/* Fecha esperada de entrega */}
          <div className={estilos.campo} data-error={errores.fechaEntrega ? true : undefined}>
            <label htmlFor="fechaEntrega">
              Fecha esperada de entrega <span className={estilos.requerido}>*</span>
            </label>
            <input
              id="fechaEntrega"
              type="date"
              value={fechaEntrega}
              onChange={e => { setFechaEntrega(e.target.value); setErrores(prev => ({ ...prev, fechaEntrega: undefined })) }}
              disabled={guardando}
              min={soloFecha(fechaRegistro)}
            />
            {errores.fechaEntrega && (
              <span className={estilos.error} role="alert">{errores.fechaEntrega}</span>
            )}
          </div>

        </div>
      </section>

      {/* ---- Sección: Productos ---- */}
      <section className={estilos.seccion}>
        <div className={estilos.seccionCabecera}>
          <h2 className={estilos.tituloSeccion}>Productos</h2>
          <button
            type="button"
            className={estilos.botonAgregar}
            onClick={agregarLinea}
            disabled={guardando}
          >
            <Icono nombre="mas" tamano={13} /> Agregar producto
          </button>
        </div>

        {/* Encabezado de la tabla de líneas */}
        {lineas.length > 0 && (
          <div className={estilos.encabezadoLineas}>
            <span>Nombre del producto</span>
            <span className={estilos.centrado}>Cantidad</span>
            <span className={estilos.alineadoDerecha}>Precio unit. ($)</span>
            <span className={estilos.alineadoDerecha}>Subtotal</span>
            <span />
          </div>
        )}

        {/* Líneas de productos */}
        <div className={estilos.listaLineas}>
          {lineas.map((linea, idx) => {
            const errLinea    = errores.lineas?.[idx] ?? {}
            const cant        = parseInt(linea.cantidad, 10) || 0
            const precio      = parseFloat(linea.precioUnitario) || 0
            const subtotal    = cant * precio
            const sugerencias = sugerenciasParaLinea(linea.nombreProducto)
            const mostrarSug  = (sugerenciasAbiertas[linea.uid] ?? false) && sugerencias.length > 0

            return (
              <div key={linea.uid} className={estilos.lineaCompra}>

                {/* Nombre del producto (con autocompletado) */}
                <div
                  className={estilos.campoNombre}
                  data-error={errLinea.nombreProducto ? true : undefined}
                >
                  <input
                    type="text"
                    value={linea.nombreProducto}
                    onChange={e => {
                      actualizarLinea(linea.uid, 'nombreProducto', e.target.value)
                      actualizarLinea(linea.uid, 'productoId', null)
                      setSugerenciasAbiertas(prev => ({ ...prev, [linea.uid]: true }))
                    }}
                    onBlur={() => {
                      // Pequeño delay para permitir clic en sugerencia
                      setTimeout(() => setSugerenciasAbiertas(prev => ({ ...prev, [linea.uid]: false })), 150)
                    }}
                    placeholder={`Producto #${idx + 1}`}
                    disabled={guardando}
                    autoComplete="off"
                  />
                  {errLinea.nombreProducto && (
                    <span className={estilos.error} role="alert">{errLinea.nombreProducto}</span>
                  )}

                  {/* Dropdown sugerencias del inventario */}
                  {mostrarSug && (
                    <ul className={estilos.dropdownSugerencias} role="listbox">
                      <li className={estilos.dropdownEncabezado}>Del inventario — click para usar precio de compra</li>
                      {sugerencias.map(p => (
                        <li key={p.id} role="option">
                          <button
                            type="button"
                            className={estilos.itemSugerencia}
                            onMouseDown={() => seleccionarProductoEnLinea(linea.uid, p)}
                          >
                            <span className={estilos.sugNombre}>{p.nombre}</span>
                            <span className={estilos.sugDetalle}>
                              Precio compra: {fmt.format(p.precioCompra)} · Stock: {p.stock}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Cantidad */}
                <div
                  className={`${estilos.campoCantidad} ${estilos.centrado}`}
                  data-error={errLinea.cantidad ? true : undefined}
                >
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={linea.cantidad}
                    onChange={e => actualizarLinea(linea.uid, 'cantidad', e.target.value)}
                    placeholder="0"
                    disabled={guardando}
                  />
                  {errLinea.cantidad && (
                    <span className={estilos.error} role="alert">{errLinea.cantidad}</span>
                  )}
                </div>

                {/* Precio unitario */}
                <div
                  className={`${estilos.campoPrecio} ${estilos.alineadoDerecha}`}
                  data-error={errLinea.precioUnitario ? true : undefined}
                >
                  <div className={estilos.inputConPrefijo}>
                    <span>$</span>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={linea.precioUnitario}
                      onChange={e => actualizarLinea(linea.uid, 'precioUnitario', e.target.value)}
                      placeholder="0.00"
                      disabled={guardando}
                    />
                  </div>
                  {errLinea.precioUnitario && (
                    <span className={estilos.error} role="alert">{errLinea.precioUnitario}</span>
                  )}
                </div>

                {/* Subtotal calculado */}
                <div className={`${estilos.subtotal} ${estilos.alineadoDerecha}`}>
                  <strong>{subtotal > 0 ? fmt.format(subtotal) : '—'}</strong>
                </div>

                {/* Quitar línea */}
                <div className={estilos.centrado}>
                  <button
                    type="button"
                    className={estilos.botonQuitar}
                    onClick={() => quitarLinea(linea.uid)}
                    disabled={guardando || lineas.length === 1}
                    aria-label={`Quitar producto ${idx + 1}`}
                    title={lineas.length === 1 ? 'Debe haber al menos un producto' : 'Quitar línea'}
                  >
                    <Icono nombre="eliminar" tamano={15} />
                  </button>
                </div>

              </div>
            )
          })}
        </div>

        {errores.general && (
          <p className={estilos.mensajeError}>{errores.general}</p>
        )}
      </section>

      {/* ---- Resumen y confirmar ---- */}
      <section className={estilos.seccionTotal}>
        <div className={estilos.resumen}>
          <div className={estilos.resumenFila}>
            <span>Estado</span>
            <span className={estilos.badgePendiente}>Pendiente</span>
          </div>
          <div className={estilos.resumenFila}>
            <span title="Cantidad de productos distintos en la compra (cada fila de la lista)">Productos en la compra</span>
            <strong>{lineas.length}</strong>
          </div>
          <div className={estilos.resumenFila}>
            <span>Total de la compra</span>
            <strong className={estilos.totalMonto}>{fmt.format(totalCompra)}</strong>
          </div>
        </div>
        <button
          type="button"
          className={estilos.botonConfirmar}
          onClick={confirmarCompra}
          disabled={guardando || lineas.length === 0}
        >
          {guardando
            ? (modoEdicion ? 'Guardando cambios...' : 'Registrando...')
            : (modoEdicion ? 'Guardar cambios' : 'Confirmar compra')
          }
        </button>
      </section>

    </div>
  )
}
