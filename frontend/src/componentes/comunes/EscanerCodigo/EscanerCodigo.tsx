import { useEffect, useRef, useState } from 'react'
import { Modal } from '../Modal/Modal'
import { crearFiltroLecturas, abrirCamaraLector } from './filtroLecturas'
import estilos from './EscanerCodigo.module.css'

interface EscanerCodigoProps {
  abierto: boolean
  onCerrar: () => void
  /** Se llama con el primer código válido leído; la ventana se cierra sola. */
  onDetectado: (codigo: string) => void
  /** Si se indica, solo se aceptan los códigos que cumplen esta condición. */
  validar?: (codigo: string) => boolean
  mensajeInvalido?: string
}

/** Ventana con la cámara para leer un código de barras (EAN-13, EAN-8 o Code 128). */
export function EscanerCodigo({ abierto, onCerrar, onDetectado, validar, mensajeInvalido }: EscanerCodigoProps) {
  const marcoRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  // Las funciones más recientes, para no reiniciar la cámara en cada render
  const onDetectadoRef = useRef(onDetectado)
  const validarRef = useRef(validar)
  useEffect(() => { onDetectadoRef.current = onDetectado; validarRef.current = validar })

  useEffect(() => {
    if (!abierto) return
    let activo = true
    let detener: (() => void) | null = null
    setError(null)
    setAviso(null)

    import('@ericblade/quagga2').then(({ default: Quagga }) => {
      if (!activo || !marcoRef.current) return
      const filtrar = crearFiltroLecturas()
      const alDetectar = (resultado: Parameters<typeof filtrar>[0]) => {
        const codigo = filtrar(resultado)
        if (!codigo) return
        if (validarRef.current && !validarRef.current(codigo)) {
          setAviso(mensajeInvalido ?? `Código no válido (${codigo})`)
          return
        }
        Quagga.offDetected(alDetectar)
        Quagga.stop()
        onDetectadoRef.current(codigo)
      }
      abrirCamaraLector(Quagga, marcoRef.current, (err) => {
        if (!activo) { Quagga.stop(); return }
        if (err) {
          console.error('Escáner:', err)
          setError('No se pudo acceder a la cámara. Revise que el navegador tenga permiso de cámara.')
          return
        }
        Quagga.onDetected(alDetectar)
        Quagga.start()
      })
      detener = () => { Quagga.offDetected(alDetectar); Quagga.stop() }
    })

    return () => { activo = false; detener?.() }
  }, [abierto, mensajeInvalido])

  return (
    <Modal abierto={abierto} titulo="Escanear código de barras" onCerrar={onCerrar} ancho="mediano">
      <div ref={marcoRef} className={estilos.marco} aria-label="Imagen de la cámara">
        <div className={estilos.guia} aria-hidden="true" />
      </div>
      {error
        ? <p className={estilos.error} role="alert">{error}</p>
        : <p className={estilos.ayuda}>{aviso ?? 'Muestre un solo código, centrado en la línea roja, y manténgalo quieto.'}</p>}
      <div className={estilos.acciones}>
        <button type="button" className={estilos.boton} onClick={onCerrar}>Cancelar</button>
      </div>
    </Modal>
  )
}
