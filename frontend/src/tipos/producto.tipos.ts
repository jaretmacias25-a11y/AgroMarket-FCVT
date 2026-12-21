// Espejo de Dominio.Entidades.Inventario.Producto
export interface Producto {
  id: string
  codigoBarras?: string   // Opcional: productos propios de la tienda pueden no tener EAN-13
  nombre: string
  precioCompra: number
  precioVenta: number
  descripcion: string
  stock: number
  stockMinimo: number
  activo: boolean
  fechaCreacion: string   // ISO 8601
  idCategoria: string
  // ganancia es calculada: precioVenta - precioCompra
}

// Espejo de Dominio.Entidades.Inventario.MovimientoInventario
export enum TipoMovimiento {
  Compra      = 'Compra',
  Venta       = 'Venta',
  Ajuste      = 'Ajuste',
  Devolucion  = 'Devolucion',
}

export interface MovimientoInventario {
  id: string
  productoId: string
  tipo: TipoMovimiento
  cantidad: number
  stockAnterior: number
  stockResultante: number
  fecha: string           // ISO 8601
  observacion: string
  usuarioId?: string      // quien hizo el movimiento; vacío en los registrados antes de guardarlo
}
