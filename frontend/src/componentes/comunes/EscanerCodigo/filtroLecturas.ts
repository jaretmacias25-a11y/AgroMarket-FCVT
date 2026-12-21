/**
 * Filtro de lecturas del escáner.
 *
 * El lector entrega muchas lecturas por segundo y algunas son erróneas (sobre todo en Code 128
 * o cuando hay varios códigos a la vista). Un código solo se acepta cuando se lee igual varias
 * veces seguidas, y se acepta una sola vez mientras siga frente a la cámara: para volver a
 * contarlo hay que retirarlo y mostrarlo otra vez.
 */
interface LecturaQuagga {
  codeResult?: {
    code?: string | null
    decodedCodes?: Array<{ error?: number }>
  }
}

interface EstadoCodigo { veces: number; ultimaVez: number; aceptado: boolean }

export function crearFiltroLecturas(lecturasNecesarias = 3, pausaMs = 1200, errorMaximo = 0.25) {
  const estados = new Map<string, EstadoCodigo>()

  return (resultado: LecturaQuagga): string | null => {
    const codigo = resultado?.codeResult?.code
    if (!codigo) return null

    // Lecturas con mucho error de decodificación se descartan
    const errores = (resultado.codeResult?.decodedCodes ?? [])
      .map(d => d.error)
      .filter((e): e is number => typeof e === 'number')
    if (errores.length > 0) {
      const promedio = errores.reduce((a, b) => a + b, 0) / errores.length
      if (promedio > errorMaximo) return null
    }

    const ahora = Date.now()
    let estado = estados.get(codigo)
    if (!estado || ahora - estado.ultimaVez > pausaMs) {
      estado = { veces: 0, ultimaVez: ahora, aceptado: false }
      estados.set(codigo, estado)
    }
    estado.veces++
    estado.ultimaVez = ahora

    if (!estado.aceptado && estado.veces >= lecturasNecesarias) {
      estado.aceptado = true
      return codigo
    }
    return null
  }
}

/**
 * Configuración común de la cámara y del lector.
 * Con exigirTrasera el celular usa sí o sí la cámara trasera (mejor enfoque);
 * sin él se acepta cualquier cámara, como la única de una computadora.
 */
export function configuracionLector(target: HTMLElement, exigirTrasera = false) {
  return {
    inputStream: {
      type: 'LiveStream',
      target,
      constraints: {
        width: 640,
        height: 480,
        facingMode: exigirTrasera ? { exact: 'environment' } : 'environment',
      },
      // Se lee solo la franja central, para no tomar códigos vecinos
      area: { top: '25%', right: '0%', left: '0%', bottom: '25%' },
    },
    // Sin el localizador la librería falla al arrancar ("Image dimensions do not comply...")
    locate: true,
    locator: { patchSize: 'medium', halfSample: true },
    numOfWorkers: 0,
    frequency: 10,
    decoder: { readers: ['ean_reader', 'ean_8_reader', 'code_128_reader'] },
  }
}

interface LectorQuagga {
  init: (config: never, alTerminar: (err: unknown) => void) => void
}

/**
 * Enciende la cámara pidiendo primero la trasera del celular. Si el equipo no tiene
 * (una computadora con su única cámara), vuelve a intentar con la que haya.
 */
export function abrirCamaraLector(Quagga: LectorQuagga, target: HTMLElement, alTerminar: (err: unknown) => void) {
  Quagga.init(configuracionLector(target, true) as never, err => {
    if (!err) { alTerminar(null); return }
    Quagga.init(configuracionLector(target, false) as never, alTerminar)
  })
}
