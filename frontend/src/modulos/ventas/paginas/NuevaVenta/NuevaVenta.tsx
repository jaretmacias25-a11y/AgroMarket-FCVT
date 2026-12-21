import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { useAuth } from '../../../../hooks/useAuth'
import { useNotificacion } from '../../../../hooks/useNotificacion'
import { RolUsuario } from '../../../../constantes/roles'
import { RUTAS } from '../../../../constantes/rutas'
import { MetodoPago } from '../../../../tipos/venta.tipos'
import type { Producto } from '../../../../tipos/producto.tipos'
import type { Cliente } from '../../../../tipos/cliente.tipos'
import * as productoServicio from '../../../../servicios/producto.servicio'
import * as clienteServicio from '../../../../servicios/cliente.servicio'
import * as ventaServicio from '../../../../servicios/venta.servicio'
import * as creditoServicio from '../../../../servicios/credito.servicio'
import type { PoliticaCredito } from '../../../../servicios/credito.servicio'
import { useCarritoVenta } from '../../hooks/useCarritoVenta'
import { Icono } from '../../../../componentes/comunes/Icono/Icono'
import { mensajeError } from '../../../../servicios/http'
import { configuracionLector, crearFiltroLecturas } from '../../../../componentes/comunes/EscanerCodigo/filtroLecturas'
import estilos from './NuevaVenta.module.css'

/* ------------------------------------------------------------------ */
/*  Tipos locales                                                       */
/* ------------------------------------------------------------------ */
type ModoIngreso = 'manual' | 'escaner'

type ModoCliente = 'final' | 'registrado' | 'nuevo'

interface FormularioCliente {
  cedula:   string
  nombre:   string
  telefono: string
  correo:   string
}

interface ErroresCliente {
  cedula?:   string
  nombre?:   string
  telefono?: string
}

const METODOS_PAGO: { valor: MetodoPago; etiqueta: string }[] = [
  { valor: MetodoPago.Efectivo,              etiqueta: 'Efectivo'       },
  { valor: MetodoPago.TarjetaDebito,         etiqueta: 'Tarjeta débito' },
  { valor: MetodoPago.TransferenciaBancaria, etiqueta: 'Transferencia'  },
  { valor: MetodoPago.Credito,               etiqueta: 'Crédito'        },
  { valor: MetodoPago.Otro,                  etiqueta: 'Otro'           },
]

const fmt = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })

/* ------------------------------------------------------------------ */
/*  Validaciones del formulario de cliente rápido                      */
/* ------------------------------------------------------------------ */
function validarCliente(f: FormularioCliente): ErroresCliente {
  const e: ErroresCliente = {}
  if (!f.cedula.trim())                      e.cedula   = 'La cédula es obligatoria.'
  else if (!/^\d{10}$/.test(f.cedula.trim())) e.cedula   = 'Debe tener exactamente 10 dígitos.'
  if (!f.nombre.trim())                      e.nombre   = 'El nombre es obligatorio.'
  if (f.telefono && !/^\d{10}$/.test(f.telefono.trim()))
                                             e.telefono = 'Debe tener 10 dígitos.'
  return e
}

/* ------------------------------------------------------------------ */
/*  Helpers de fecha                                                    */
/* ------------------------------------------------------------------ */
function ahoraLocal(): string {
  // Retorna YYYY-MM-DDTHH:mm en hora local (formato para input datetime-local)
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}

/* ------------------------------------------------------------------ */
/*  Componente principal                                               */
/* ------------------------------------------------------------------ */
export function NuevaVenta() {
  const { id }                   = useParams<{ id: string }>()
  const modoEdicion              = !!id
  const { usuario }              = useAuth()
  const navegar                  = useNavigate()
  const { mostrarNotificacion }  = useNotificacion()
  const esAdmin                  = usuario?.rol === RolUsuario.Administrador
  const esVendedor               = usuario?.rol === RolUsuario.Vendedor

  /* ---- Modo de ingreso (solo relevante para vendedor) ---- */
  const location = useLocation()
  const pideEscaner = (location.state as { modo?: string } | null)?.modo === 'escaner'
  const [modoIngreso, setModoIngreso] = useState<ModoIngreso | null>(
    pideEscaner ? 'escaner' : esAdmin ? 'manual' : null
  )
  // La cámara se enciende después de que el recuadro del escáner existe en pantalla
  const [encenderCamara, setEncenderCamara] = useState(false)

  /* ---- Fecha/hora ---- */
  const [fechaHora, setFechaHora] = useState<string>(ahoraLocal())
  const [fechaEditada, setFechaEditada] = useState(false)
  useEffect(() => {
    if (fechaEditada || !esAdmin || modoEdicion) return
    const intervalo = setInterval(() => setFechaHora(ahoraLocal()), 60_000)
    return () => clearInterval(intervalo)
  }, [fechaEditada, esAdmin, modoEdicion])

  /* ---- Carrito ---- */
  const carrito = useCarritoVenta()

  /* ---- Productos ---- */
  const [terminoBusqueda, setTerminoBusqueda]         = useState('')
  const [resultadosBusqueda, setResultadosBusqueda]   = useState<Producto[]>([])
  const [todosProductos, setTodosProductos]           = useState<Producto[]>([])
  const [productoNoEncontrado, setProductoNoEncontrado] = useState(false)

  useEffect(() => {
    productoServicio.obtenerTodos().then(setTodosProductos)
  }, [])

  /* ---- Método de pago ---- */
  const [metodoPago, setMetodoPago] = useState<MetodoPago>(MetodoPago.Efectivo)
  const esCredito = metodoPago === MetodoPago.Credito

  /* ---- Cliente ---- */
  const [modoCliente, setModoCliente]         = useState<ModoCliente>('final')
  const [busquedaCliente, setBusquedaCliente] = useState('')
  const [clientesEncontrados, setClientesEncontrados] = useState<Cliente[]>([])
  const [clienteSeleccionado, setClienteSeleccionado] = useState<Cliente | null>(null)
  const [todosClientes, setTodosClientes]     = useState<Cliente[]>([])

  useEffect(() => {
    clienteServicio.obtenerTodos().then(setTodosClientes)
  }, [])

  /* ---- Política de crédito del dueño: plazo y deuda máxima por cliente ---- */
  const [politica, setPolitica] = useState<PoliticaCredito | null>(null)
  const [deudaCliente, setDeudaCliente] = useState<number | null>(null)
  useEffect(() => {
    creditoServicio.obtenerPolitica().then(setPolitica).catch(() => setPolitica(null))
  }, [])
  useEffect(() => {
    if (!esCredito || !clienteSeleccionado) { setDeudaCliente(null); return }
    let vigente = true
    creditoServicio.obtenerPorCliente(clienteSeleccionado.id).then(lista => {
      if (!vigente) return
      // Al editar, el crédito de esta misma venta no cuenta como deuda previa
      const deuda = lista
        .filter(c => c.montoTotal - c.montoPagado > 0 && c.ventaId !== id)
        .reduce((s, c) => s + Math.round((c.montoTotal - c.montoPagado) * 100), 0) / 100
      setDeudaCliente(deuda)
    }).catch(() => vigente && setDeudaCliente(null))
    return () => { vigente = false }
  }, [esCredito, clienteSeleccionado, id])
  const maximoCredito = politica?.montoMaximoPorCliente ?? null
  const creditoDisponible = maximoCredito !== null && deudaCliente !== null
    ? Math.max(0, Math.round((maximoCredito - deudaCliente) * 100) / 100)
    : null
  const superaLimite = esCredito && creditoDisponible !== null && carrito.totalVenta > creditoDisponible + 0.001

  /* ---- Buscador de productos ---- */
  useEffect(() => {
    const q = terminoBusqueda.trim().toLowerCase()
    if (!q) { setResultadosBusqueda([]); setProductoNoEncontrado(false); return }
    const found = todosProductos.filter(p =>
      p.nombre.toLowerCase().includes(q) || (p.codigoBarras ?? '').includes(q)
    )
    setResultadosBusqueda(found)
    setProductoNoEncontrado(found.length === 0)
  }, [terminoBusqueda, todosProductos])

  function seleccionarProducto(producto: Producto) {
    carrito.agregarProducto(producto)
    setTerminoBusqueda('')
    setResultadosBusqueda([])
    setProductoNoEncontrado(false)
  }
  const [cargandoEdicion, setCargandoEdicion] = useState(modoEdicion)

  useEffect(() => {
    if (!modoEdicion || !id) return

    async function cargarVenta() {
      try {
        const [venta, productos, clientes] = await Promise.all([
          ventaServicio.obtenerPorId(id!),
          productoServicio.obtenerTodos(),
          clienteServicio.obtenerTodos(),
        ])

        // Precargar carrito con los productos de la venta
        const lineas = venta.detalles
          .map(d => {
            const producto = productos.find(p => p.id === d.productoId)
            if (!producto) return null
            return { producto, cantidad: d.cantidad }
          })
          .filter((l): l is NonNullable<typeof l> => l !== null)
        carrito.cargarLineas(lineas)

        // Precargar método de pago
        setMetodoPago(venta.metodoPago)

        // Precargar fecha
        setFechaHora(
          venta.fecha
            ? new Date(venta.fecha).toISOString().slice(0, 16)
            : ahoraLocal()
        )
        setFechaEditada(true)

        // Precargar cliente
        if (venta.clienteId) {
          const cliente = clientes.find(c => c.id === venta.clienteId)
          if (cliente) {
            setClienteSeleccionado(cliente)
            setModoCliente('registrado')
            setBusquedaCliente(cliente.nombre)
          }
        }

        // En edición el vendedor siempre usa modo manual
        setModoIngreso('manual')
      } catch {
        mostrarNotificacion('No se pudo cargar la venta para edición', 'error')
        navegar(RUTAS.ventas)
      } finally {
        setCargandoEdicion(false)
      }
    }

    cargarVenta()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, modoEdicion])

  useEffect(() => {
    const q = busquedaCliente.trim().toLowerCase()
    if (!q || modoCliente !== 'registrado') { setClientesEncontrados([]); return }
    setClientesEncontrados(
      todosClientes.filter(c =>
        c.nombre.toLowerCase().includes(q) || c.cedula.includes(q)
      )
    )
  }, [busquedaCliente, modoCliente, todosClientes])

  /* ---- Formulario de cliente rápido ---- */
  const [formCliente, setFormCliente] = useState<FormularioCliente>(
    { cedula: '', nombre: '', telefono: '', correo: '' }
  )
  const [erroresCliente, setErroresCliente] = useState<ErroresCliente>({})
  const [guardandoCliente, setGuardandoCliente] = useState(false)

  async function registrarClienteRapido() {
    const errores = validarCliente(formCliente)
    if (Object.keys(errores).length > 0) { setErroresCliente(errores); return }
    setGuardandoCliente(true)
    try {
      const nuevo = await clienteServicio.crear({
        cedula:         formCliente.cedula.trim(),
        nombre:         formCliente.nombre.trim(),
        telefono:       formCliente.telefono.trim(),
        correo:         formCliente.correo.trim(),
        fechaRegistro:  new Date().toISOString(),
        bloqueado:      false,
      })
      setTodosClientes(prev => [...prev, nuevo])
      setClienteSeleccionado(nuevo)
      setModoCliente('registrado')
      setFormCliente({ cedula: '', nombre: '', telefono: '', correo: '' })
      mostrarNotificacion(`Cliente "${nuevo.nombre}" registrado`, 'exito')
    } catch (error) {
      mostrarNotificacion(mensajeError(error, 'No se pudo registrar el cliente'), 'error')
    } finally {
      setGuardandoCliente(false)
    }
  }

  /* ---- Escáner (solo vendedor) ---- */
  const scannerRef  = useRef<HTMLDivElement>(null)
  const [escaneando, setEscaneando] = useState(false)
  const [errorEscaner, setErrorEscaner] = useState<string | null>(null)

  const detenerEscaner = useCallback(() => {
    import('@ericblade/quagga2').then(({ default: Quagga }) => {
      Quagga.stop()
      setEscaneando(false)
    })
  }, [])

  const iniciandoEscaner = useRef(false)
  // El lector usa siempre la lista y el carrito actuales, aunque haya arrancado antes de que carguen
  const productosRef = useRef(todosProductos)
  const carritoRef = useRef(carrito)
  useEffect(() => { productosRef.current = todosProductos; carritoRef.current = carrito })
  const iniciarEscaner = useCallback(() => {
    if (!scannerRef.current || iniciandoEscaner.current) return
    iniciandoEscaner.current = true
    setErrorEscaner(null)
    import('@ericblade/quagga2').then(({ default: Quagga }) => {
      Quagga.init(configuracionLector(scannerRef.current!) as Parameters<typeof Quagga.init>[0], (err) => {
        iniciandoEscaner.current = false
        if (err) { console.error('Escáner:', err); setErrorEscaner('No se pudo acceder a la cámara. Revise que el navegador tenga permiso de cámara.'); return }
        Quagga.start()
        setEscaneando(true)
      })

      // Un código se acepta tras leerse igual varias veces, y una sola vez mientras siga a la vista
      const filtrar = crearFiltroLecturas()
      const avisados = new Map<string, number>()
      Quagga.offDetected()
      Quagga.onDetected((result) => {
        const codigo = filtrar(result)
        if (!codigo) return

        const producto = productosRef.current.find(p => p.codigoBarras === codigo)
        if (producto) {
          carritoRef.current.agregarProducto(producto)
          mostrarNotificacion(`Agregado: ${producto.nombre}`, 'exito')
        } else if (Date.now() - (avisados.get(codigo) ?? 0) > 5000) {
          avisados.set(codigo, Date.now())
          mostrarNotificacion(`Producto no encontrado (${codigo})`, 'advertencia')
        }
      })
    })
  }, [todosProductos, carrito, mostrarNotificacion])

  useEffect(() => {
    if (!encenderCamara || modoIngreso !== 'escaner' || !scannerRef.current) return
    setEncenderCamara(false)
    iniciarEscaner()
  }, [encenderCamara, modoIngreso, iniciarEscaner])

  // El botón Escanear de la barra superior también funciona estando ya en esta pantalla
  useEffect(() => {
    if (pideEscaner && !modoEdicion) { setModoIngreso('escaner'); setEncenderCamara(true) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key])

  // Detener escáner al desmontar
  useEffect(() => {
    return () => { if (escaneando) detenerEscaner() }
  }, [escaneando, detenerEscaner])

  /* ---- Validación y envío ---- */
  const [erroresVenta, setErroresVenta] = useState<Record<string, string>>({})
  const [guardando, setGuardando]       = useState(false)

  function validarVenta(): boolean {
    const e: Record<string, string> = {}
    if (carrito.estaVacio)                         e.carrito = 'Agrega al menos un producto.'
    if (!metodoPago)                               e.metodoPago = 'Selecciona un método de pago.'
    if (esCredito && modoCliente === 'final')       e.cliente = 'Las ventas a crédito requieren un cliente registrado.'
    if (modoCliente === 'registrado' && !clienteSeleccionado)
                                                   e.cliente = 'Selecciona un cliente de la lista.'
    if (esCredito && clienteSeleccionado?.bloqueado)
                                                   e.cliente = 'El cliente está bloqueado y no puede comprar a crédito.'
    else if (superaLimite)
      e.cliente = `La venta supera el crédito disponible del cliente (${fmt.format(creditoDisponible ?? 0)}).`
    setErroresVenta(e)
    return Object.keys(e).length === 0
  }

  async function confirmarVenta() {
    if (!validarVenta()) return
    setGuardando(true)
    try {
      const detalles = carrito.lineas.map((l, i) => ({
        id:             `dv-temp-${i}`,
        ventaId:        id ?? '',
        productoId:     l.producto.id,
        cantidad:       l.cantidad,
        precioUnitario: l.producto.precioVenta,
      }))

      const fechaISO = esAdmin
        ? new Date(fechaHora).toISOString()
        : new Date().toISOString()

      if (modoEdicion && id) {
        await ventaServicio.actualizar(id, {
          fecha:      fechaISO,
          total:      carrito.totalVenta,
          esCredito:  esCredito,
          metodoPago: metodoPago,
          clienteId:  clienteSeleccionado?.id ?? undefined,
          detalles,
        })
        mostrarNotificacion('Venta actualizada correctamente', 'exito')
      } else {
        await ventaServicio.crear({
          numeroFactura: `FACT-${Date.now()}`,
          fecha:      fechaISO,
          total:      carrito.totalVenta,
          esCredito:  esCredito,
          metodoPago: metodoPago,
          usuarioId:  String(usuario?.id ?? ''),
          clienteId:  clienteSeleccionado?.id ?? undefined,
          detalles,
        })
        mostrarNotificacion('Venta registrada correctamente', 'exito')
      }
      navegar(RUTAS.ventas)
    } catch (error) {
      mostrarNotificacion(mensajeError(error, 'No se pudo guardar la venta'), 'error')
    } finally {
      setGuardando(false)
    }
  }

  /* ---------------------------------------------------------------- */
  /*  RENDER                                                           */
  /* ---------------------------------------------------------------- */

  // Cargando datos de la venta a editar
  if (cargandoEdicion) {
    return (
      <div className={estilos.pagina}>
        <div className={estilos.encabezado}>
          <p className={estilos.eyebrow}>Ventas / Editar venta</p>
          <h1>Cargando venta...</h1>
        </div>
      </div>
    )
  }

  // Vendedor: pantalla previa para elegir modo de ingreso (solo en creación)
  if (esVendedor && modoIngreso === null && !modoEdicion) {
    return (
      <div className={estilos.pagina}>
        <div className={estilos.encabezado}>
          <p className={estilos.eyebrow}>Ventas / Nueva venta</p>
          <h1>¿Cómo deseas registrar la venta?</h1>
        </div>
        <div className={estilos.seleccionModo}>
          <button
            type="button"
            className={estilos.tarjetaModo}
            onClick={() => setModoIngreso('manual')}
          >
            <Icono nombre="editar" tamano={32} />
            <strong>Ingreso manual</strong>
            <p>Busca los productos por nombre o código de barras.</p>
          </button>
          <button
            type="button"
            className={estilos.tarjetaModo}
            onClick={() => { setModoIngreso('escaner'); setEncenderCamara(true) }}
          >
            <Icono nombre="escanear" tamano={32} />
            <strong>Escanear productos</strong>
            <p>Usa la cámara para escanear los códigos de barras.</p>
          </button>
        </div>
        <button
          type="button"
          className={estilos.botonSecundario}
          onClick={() => navegar(RUTAS.ventas)}
        >
          Cancelar
        </button>
      </div>
    )
  }

  return (
    <div className={estilos.pagina}>

      {/* Encabezado */}
      <div className={estilos.encabezado}>
        <div>
          <p className={estilos.eyebrow}>
            Ventas / {modoEdicion ? 'Editar venta' : 'Nueva venta'}
          </p>
          <h1>{modoEdicion ? `Editar venta` : 'Registrar venta'}</h1>
        </div>
        <button
          type="button"
          className={estilos.botonSecundario}
          onClick={() => navegar(RUTAS.ventas)}
          disabled={guardando}
        >
          Cancelar
        </button>
      </div>

      {/* ---- Modo escáner ---- */}
      {modoIngreso === 'escaner' && (
        <section className={estilos.seccion}>
          <div className={estilos.seccionCabecera}>
            <h2>Escanear productos</h2>
            {escaneando
              ? <button type="button" className={estilos.botonSecundario} onClick={detenerEscaner}>
                  <Icono nombre="ojo" tamano={14} /> Detener escáner
                </button>
              : <button type="button" className={estilos.botonPrimario} onClick={iniciarEscaner}>
                  <Icono nombre="escanear" tamano={14} /> Iniciar escáner
                </button>
            }
          </div>

          {errorEscaner && (
            <p className={estilos.mensajeError}>{errorEscaner}</p>
          )}

          {/* Contenedor del stream de video */}
          <div
            ref={scannerRef}
            className={`${estilos.scannerFrame} ${escaneando ? estilos.scannerActivo : ''}`}
            aria-label="Área de escaneo de código de barras"
          >
            {escaneando && <div className={estilos.guia} aria-hidden="true" />}
            {!escaneando && (
              <div className={estilos.scannerPlaceholder}>
                <Icono nombre="escanear" tamano={40} />
                <p>Presiona "Iniciar escáner" para activar la cámara</p>
              </div>
            )}
          </div>

          <p className={estilos.ayuda}>
            Muestre un solo código a la vez, centrado en la línea roja. Cada producto se agrega
            una vez; para sumar otra unidad, retírelo y muéstrelo de nuevo. Cuando termine,
            complete el método de pago y el cliente.
          </p>
        </section>
      )}

      {/* ---- Modo manual: fecha/hora ---- */}
      {modoIngreso === 'manual' && (
        <section className={estilos.seccion}>
          <h2 className={estilos.tituloSeccion}>Fecha y hora de la venta</h2>
          <div className={estilos.campoFecha}>
            <label htmlFor="fechaHora">
              Fecha y hora
              {esAdmin && <span className={estilos.etiquetaEditable}> (editable)</span>}
            </label>
            <input
              id="fechaHora"
              type="datetime-local"
              value={fechaHora}
              onChange={e => { setFechaHora(e.target.value); setFechaEditada(true) }}
              disabled={!esAdmin || guardando}
            />
          </div>
        </section>
      )}

      {/* ---- Buscador de productos ---- */}
      <section className={estilos.seccion}>
        <div className={estilos.seccionCabecera}>
          <h2 className={estilos.tituloSeccion}>Productos</h2>
          {modoIngreso !== 'escaner' && !modoEdicion && (
            <button type="button" className={estilos.botonSecundario}
              onClick={() => { setModoIngreso('escaner'); setEncenderCamara(true) }}>
              <Icono nombre="escanear" tamano={14} /> Escanear con cámara
            </button>
          )}
        </div>

        <div className={estilos.buscadorProducto}>
          <label htmlFor="buscarProducto">Buscar por nombre o código de barras</label>
          <div className={estilos.inputConIcono}>
            <Icono nombre="buscar" tamano={16} />
            <input
              id="buscarProducto"
              type="search"
              value={terminoBusqueda}
              onChange={e => setTerminoBusqueda(e.target.value)}
              placeholder="Ej: Urea 46% o 7700001000011"
              disabled={guardando}
              autoComplete="off"
            />
          </div>

          {/* Resultados de búsqueda */}
          {resultadosBusqueda.length > 0 && (
            <ul className={estilos.listaResultados} role="listbox">
              {resultadosBusqueda.map(p => (
                <li key={p.id} role="option">
                  <button
                    type="button"
                    className={estilos.itemResultado}
                    onClick={() => seleccionarProducto(p)}
                    disabled={p.stock === 0}
                  >
                    <div>
                      <strong>{p.nombre}</strong>
                      <span>{p.codigoBarras}</span>
                    </div>
                    <div className={estilos.itemResultadoDerecha}>
                      <span>{fmt.format(p.precioVenta)}</span>
                      <span className={p.stock === 0 ? estilos.sinStock : estilos.conStock}>
                        {p.stock === 0 ? 'Sin stock' : `Stock: ${p.stock}`}
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {productoNoEncontrado && (
            <p className={estilos.mensajeError}>
              Producto no encontrado para "{terminoBusqueda}"
            </p>
          )}
        </div>

        {erroresVenta.carrito && (
          <p className={estilos.mensajeError}>{erroresVenta.carrito}</p>
        )}

        {/* Carrito */}
        {!carrito.estaVacio && (
          <div className={estilos.carrito}>
            <div className={estilos.carritoEncabezado}>
              <span>Producto</span>
              <span className={estilos.centrado}>Precio unit.</span>
              <span className={estilos.centrado}>Cantidad</span>
              <span className={estilos.alineadoDerecha}>Subtotal</span>
              <span />
            </div>
            {carrito.lineas.map(linea => (
              <div key={linea.producto.id} className={estilos.carritoFila}>
                <span className={estilos.carritoNombreProducto}>{linea.producto.nombre}</span>
                <span className={estilos.centrado}>{fmt.format(linea.producto.precioVenta)}</span>
                <div className={estilos.controlCantidad}>
                  <button
                    type="button"
                    onClick={() => carrito.actualizarCantidad(linea.producto.id, linea.cantidad - 1)}
                    disabled={guardando}
                    aria-label="Disminuir cantidad"
                  >−</button>
                  <input
                    type="number"
                    min={1}
                    value={linea.cantidad}
                    onChange={e => carrito.actualizarCantidad(linea.producto.id, parseInt(e.target.value) || 1)}
                    disabled={guardando}
                    aria-label={`Cantidad de ${linea.producto.nombre}`}
                  />
                  <button
                    type="button"
                    onClick={() => carrito.actualizarCantidad(linea.producto.id, linea.cantidad + 1)}
                    disabled={guardando || linea.cantidad >= linea.producto.stock}
                    aria-label="Aumentar cantidad"
                  >+</button>
                </div>
                <strong className={estilos.alineadoDerecha}>
                  {fmt.format(linea.producto.precioVenta * linea.cantidad)}
                </strong>
                <button
                  type="button"
                  className={estilos.botonQuitar}
                  onClick={() => carrito.quitarProducto(linea.producto.id)}
                  disabled={guardando}
                  aria-label={`Quitar ${linea.producto.nombre}`}
                >
                  <Icono nombre="eliminar" tamano={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ---- Método de pago ---- */}
      <section className={estilos.seccion}>
        <h2 className={estilos.tituloSeccion}>Método de pago</h2>
        <div className={estilos.grupoMetodos}>
          {METODOS_PAGO.map(m => (
            <button
              key={m.valor}
              type="button"
              className={`${estilos.botonMetodo} ${metodoPago === m.valor ? estilos.botonMetodoActivo : ''}`}
              onClick={() => setMetodoPago(m.valor)}
              disabled={guardando}
            >
              {m.etiqueta}
            </button>
          ))}
        </div>
        {erroresVenta.metodoPago && (
          <p className={estilos.mensajeError}>{erroresVenta.metodoPago}</p>
        )}
      </section>

      {/* ---- Cliente ---- */}
      <section className={estilos.seccion}>
        <h2 className={estilos.tituloSeccion}>
          Cliente{esCredito && <span className={estilos.requerido}> * (requerido para crédito)</span>}
        </h2>

        <div className={estilos.grupoMetodos}>
          {(['final', 'registrado', 'nuevo'] as ModoCliente[]).map(modo => {
            const etiqueta = modo === 'final' ? 'Consumidor final'
              : modo === 'registrado' ? 'Cliente registrado'
              : 'Registrar nuevo cliente'
            return (
              <button
                key={modo}
                type="button"
                className={`${estilos.botonMetodo} ${modoCliente === modo ? estilos.botonMetodoActivo : ''}`}
                onClick={() => { setModoCliente(modo); setClienteSeleccionado(null) }}
                disabled={guardando}
              >
                {etiqueta}
              </button>
            )
          })}
        </div>

        {/* Buscador de cliente registrado */}
        {modoCliente === 'registrado' && (
          <div className={estilos.buscadorCliente}>
            <div className={estilos.inputConIcono}>
              <Icono nombre="buscar" tamano={16} />
              <input
                type="search"
                value={busquedaCliente}
                onChange={e => { setBusquedaCliente(e.target.value); setClienteSeleccionado(null) }}
                placeholder="Buscar por nombre o cédula"
                disabled={guardando}
                autoComplete="off"
              />
            </div>
            {clientesEncontrados.length > 0 && !clienteSeleccionado && (
              <ul className={estilos.listaResultados} role="listbox">
                {clientesEncontrados.map(c => (
                  <li key={c.id} role="option">
                    <button
                      type="button"
                      className={estilos.itemResultado}
                      onClick={() => { setClienteSeleccionado(c); setBusquedaCliente(c.nombre) }}
                    >
                      <strong>{c.nombre}</strong>
                      <span>{c.cedula}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {clienteSeleccionado && (
              <div className={estilos.clienteSeleccionado}>
                <Icono nombre="clientes" tamano={16} />
                <span><strong>{clienteSeleccionado.nombre}</strong> — {clienteSeleccionado.cedula}</span>
                <button type="button" onClick={() => { setClienteSeleccionado(null); setBusquedaCliente('') }}>
                  <Icono nombre="eliminar" tamano={13} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Formulario de cliente nuevo */}
        {modoCliente === 'nuevo' && (
          <div className={estilos.formClienteRapido}>
            <div className={estilos.grilla2}>
              <div className={estilos.campo}>
                <label htmlFor="cli-cedula">Cédula <span className={estilos.requerido}>*</span></label>
                <input id="cli-cedula" type="text" maxLength={10}
                  value={formCliente.cedula}
                  onChange={e => setFormCliente(f => ({ ...f, cedula: e.target.value.replace(/\D/g,'') }))}
                  disabled={guardandoCliente} />
                {erroresCliente.cedula && <span className={estilos.mensajeError}>{erroresCliente.cedula}</span>}
              </div>
              <div className={estilos.campo}>
                <label htmlFor="cli-nombre">Nombre <span className={estilos.requerido}>*</span></label>
                <input id="cli-nombre" type="text"
                  value={formCliente.nombre}
                  onChange={e => setFormCliente(f => ({ ...f, nombre: e.target.value }))}
                  disabled={guardandoCliente} />
                {erroresCliente.nombre && <span className={estilos.mensajeError}>{erroresCliente.nombre}</span>}
              </div>
              <div className={estilos.campo}>
                <label htmlFor="cli-telefono">Teléfono</label>
                <input id="cli-telefono" type="tel" maxLength={10}
                  value={formCliente.telefono}
                  onChange={e => setFormCliente(f => ({ ...f, telefono: e.target.value.replace(/\D/g,'') }))}
                  disabled={guardandoCliente} />
                {erroresCliente.telefono && <span className={estilos.mensajeError}>{erroresCliente.telefono}</span>}
              </div>
              <div className={estilos.campo}>
                <label htmlFor="cli-correo">Correo</label>
                <input id="cli-correo" type="email"
                  value={formCliente.correo}
                  onChange={e => setFormCliente(f => ({ ...f, correo: e.target.value }))}
                  disabled={guardandoCliente} />
              </div>
            </div>
            <button type="button" className={estilos.botonPrimario}
              onClick={registrarClienteRapido} disabled={guardandoCliente}>
              {guardandoCliente ? 'Registrando...' : 'Registrar y continuar'}
            </button>
          </div>
        )}

        {/* Condiciones del crédito según la política del dueño */}
        {esCredito && politica && (
          <div className={`${estilos.condicionesCredito} ${superaLimite ? estilos.condicionesExcedidas : ''}`} role="status">
            <p>
              <strong>Plazo:</strong> {politica.diasPlazo} días — vence el{' '}
              {new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' })
                .format(new Date(Date.now() + politica.diasPlazo * 86_400_000))}
            </p>
            {maximoCredito !== null && (
              <p>
                <strong>Máximo por cliente:</strong> {fmt.format(maximoCredito)}
                {clienteSeleccionado && deudaCliente !== null && (
                  <> · Debe {fmt.format(deudaCliente)} · <strong>Disponible: {fmt.format(creditoDisponible ?? 0)}</strong></>
                )}
              </p>
            )}
          </div>
        )}

        {erroresVenta.cliente && (
          <p className={estilos.mensajeError}>{erroresVenta.cliente}</p>
        )}
      </section>

      {/* ---- Total + confirmar ---- */}
      <section className={estilos.seccionTotal}>
        <div className={estilos.totalVenta}>
          <span>Total de la venta</span>
          <strong>{fmt.format(carrito.totalVenta)}</strong>
        </div>
        <button
          type="button"
          className={estilos.botonConfirmar}
          onClick={confirmarVenta}
          disabled={guardando || carrito.estaVacio}
        >
          {guardando
            ? (modoEdicion ? 'Guardando cambios...' : 'Registrando venta...')
            : (modoEdicion ? 'Guardar cambios' : 'Confirmar venta')
          }
        </button>
      </section>

    </div>
  )
}
