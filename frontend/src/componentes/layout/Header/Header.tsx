import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../hooks/useAuth'
import { RUTAS } from '../../../constantes/rutas'
import { RolUsuario } from '../../../constantes/roles'
import { Icono } from '../../comunes/Icono/Icono'
import estilos from './Header.module.css'

const etiquetaRol: Record<RolUsuario, string> = {
  [RolUsuario.Administrador]: 'Administrador',
  [RolUsuario.Vendedor]: 'Vendedor',
}

export function Header() {
  const { usuario } = useAuth()
  const navegar = useNavigate()

  return (
    <header className={estilos.header}>

      {/* Buscador global */}
      <div className={estilos.izquierda}>
        <label className={estilos.buscador}>
          <Icono nombre="buscar" tamano={16} />
          <input
            type="search"
            placeholder="Buscar reporte o producto..."
            aria-label="Búsqueda global"
          />
        </label>
      </div>

      {/* Acciones del header */}
      <div className={estilos.derecha}>

        {/* Botón escanear — vendedor y administrador (los dos registran ventas) */}
        {usuario && (
          <button
            type="button"
            className={estilos.botonEscanear}
            aria-label="Escanear código de barras"
            title="Escanear producto"
            onClick={() => navegar(RUTAS.ventasNueva, { state: { modo: 'escaner' } })}
          >
            <Icono nombre="escanear" tamano={16} />
            <span>Escanear</span>
          </button>
        )}

        {/* Notificaciones — pendiente de implementación */}
        <button
          type="button"
          className={estilos.botonIcono}
          aria-label="Notificaciones"
          title="Notificaciones (próximamente)"
          disabled
        >
          <Icono nombre="campana" tamano={18} />
        </button>

        {/* Configuración — pendiente de implementación */}
        <button
          type="button"
          className={estilos.botonIcono}
          aria-label="Configuración"
          title="Configuración (próximamente)"
          disabled
        >
          <Icono nombre="configuracion" tamano={18} />
        </button>

        {/* Separador visual */}
        <div className={estilos.separador} aria-hidden="true" />

        {/* Perfil del usuario */}
        {usuario && (
          <div className={estilos.perfil} title={usuario.email}>
            <div className={estilos.infoUsuario}>
              <span className={estilos.nombreUsuario}>{usuario.nombre}</span>
              <span className={estilos.rolUsuario}>{etiquetaRol[usuario.rol]}</span>
            </div>
            <div className={estilos.avatarInicial} aria-hidden="true">
              {usuario.nombre.charAt(0).toUpperCase()}
            </div>
          </div>
        )}

      </div>
    </header>
  )
}
