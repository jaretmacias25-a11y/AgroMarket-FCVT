# AgroMarket FCVT — Sistema de inventario y contabilidad

Sistema web para el punto de venta AgroMarket de la FCVT (ULEAM): ventas al contado y a crédito, compras a proveedores,
inventario con kardex, créditos de clientes, gastos y reportes financieros. Lo inició un equipo anterior y se
terminó como proyecto de vinculación con la sociedad (periodo 2026-2).

| Carpeta | Contenido |
|---|---|
| `backend/` | API REST en .NET 10 con arquitectura en capas (Dominio, Aplicación, Infraestructura, API), CQRS, EF Core y PostgreSQL. Incluye el orquestador .NET Aspire (`backend.AppHost`). |
| `frontend/` | Aplicación React 19 + TypeScript + Vite. |
| `docs/` | Análisis de requisitos, roles y casos de uso. |

## Requisitos

- [.NET SDK 10](https://dotnet.microsoft.com/download)
- [Node.js 20 o superior](https://nodejs.org/)
- PostgreSQL 16 (local) **o** Docker Desktop (si se usa Aspire, que crea PostgreSQL y pgAdmin en contenedores)

## Probar todo con Docker (recomendado)

Con [Docker Desktop](https://www.docker.com/products/docker-desktop/) abierto, desde la raíz del repositorio:

```bash
docker compose up -d --build
```

Se levantan cuatro contenedores: PostgreSQL, la API, el frontend y uno que carga datos de prueba
(`datos-prueba/sembrar.py`). Es un entorno aparte: no toca la base de datos ni la API publicadas.

| Qué | Dirección |
|---|---|
| Sistema | http://localhost:8080 |
| API | http://localhost:5005/api (estado: `/api/estado`) |
| PostgreSQL | `localhost:5433`, base `agromarket`, usuario y clave `agromarket` |

| Usuario | Correo | Contraseña |
|---|---|---|
| Administrador | admin@agromarket.com | `Admin123*` |
| Vendedor | juan@agromarket.com | `Vende123*` |
| Vendedora | ana@agromarket.com | `Vende123*` |
| Vendedor desactivado (no puede entrar) | luis@agromarket.com | `Vende123*` |

Datos de prueba: 16 productos (3 con stock bajo), 8 clientes (1 bloqueado), 4 proveedores (1 inactivo),
unas 60 ventas repartidas en los últimos 6 meses, 5 créditos (vencidos, con abonos, por vencer y pagado),
5 compras (entregadas, pendientes —una con un producto nuevo por código de barras— y cancelada) y gastos mensuales.

```bash
docker compose logs datos-prueba   # ver el resultado de la carga de datos
docker compose down                # detener (los datos se conservan)
docker compose down -v             # detener y borrar los datos; al volver a levantar se cargan de nuevo
```

## Cómo ejecutar sin Docker

### 1. Backend

**Opción A — con Aspire y Docker (recomendada):**

```bash
cd backend
dotnet run --project backend.AppHost
```

Aspire levanta PostgreSQL, pgAdmin (puerto 5555) y la API, y abre su panel con las direcciones de cada servicio.

**Opción B — con PostgreSQL instalado en la máquina:**

La cadena de conexión de desarrollo está en `backend/API/appsettings.Development.json`
(`Host=localhost;Port=5432;Database=AgromarketFCVT;Username=postgres;Password=postgres`). Ajústela a su instalación y ejecute:

```bash
cd backend
dotnet run --project API --launch-profile http
```

La API queda en `http://localhost:5005/api`. Al arrancar aplica las migraciones y crea los datos mínimos:

- Administrador inicial: **admin@agromarket.com** / **Admin123\*** (cámbiela después del primer ingreso)
- Categorías base de productos y el plan de cuentas contable

En producción configure la clave de los tokens y el administrador inicial con variables de entorno
(`Jwt__Clave` con al menos 32 caracteres, `AdministradorInicial__Email`, `AdministradorInicial__Contrasena`).

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Abra `http://localhost:5173`. Si la API corre en otra dirección, copie `.env.example` como `.env` y cambie `VITE_API_URL`.

## Pruebas

```bash
# Pruebas unitarias del backend (44 pruebas)
cd backend
dotnet test Aplicacion.Tests

# Prueba de punta a punta de la API (requiere la API en marcha y una base de datos nueva)
python3 backend/pruebas-integracion/prueba_api.py

# Compilación del frontend con verificación de tipos
cd frontend
npm run build
```

## Módulos y reglas principales

| Módulo | Endpoints | Reglas |
|---|---|---|
| Autenticación | `POST /api/auth/login` | Token JWT de 8 horas; contraseñas con hash PBKDF2. |
| Usuarios | `/api/usuarios` | Solo administrador. Siempre queda al menos un administrador activo. |
| Inventario | `/api/productos`, `/api/categorias`, `/api/movimientos-inventario` | Código de barras único; los ajustes de stock quedan en el kardex. |
| Ventas | `/api/ventas` | Descuenta stock; una venta a crédito exige cliente y abre su crédito con el plazo de la política de crédito. Cancelar devuelve el stock. |
| Compras | `/api/compras` | Estados Pendiente → Entregado (suma stock) o Cancelado. Entregado y Cancelado son finales; un error en una compra entregada se corrige con un ajuste de stock. |
| Créditos | `/api/creditos`, `/api/clientes/{id}/abonos` | Abonos sin superar el saldo; un abono único se reparte entre los créditos del cliente; los créditos atrasados se marcan como vencidos. |
| Clientes y proveedores | `/api/clientes`, `/api/proveedores` | Cédula y RUC únicos; con historial se bloquean o desactivan en lugar de eliminarse. |
| Gastos | `/api/gastos` | Solo administrador; alimentan los reportes de ingresos y gastos y el flujo de caja. |

Cada venta, compra recibida, abono y gasto genera su asiento contable sobre el plan de cuentas predeterminado
(`Dominio/Entidades/Contabilidad/CuentasPredeterminadas.cs`).

## Política de crédito

El dueño define cuántos días tiene el cliente para pagar y cuánto puede deber como máximo. Se configura en el servidor,
sin pantalla, y se aplica a los créditos **nuevos** (los anteriores conservan su fecha):

| Variable | Qué controla | Valor por defecto |
|---|---|---|
| `PoliticaCredito__DiasPlazo` | Días para pagar un crédito (1 a 365) | `30` |
| `PoliticaCredito__MontoMaximoPorCliente` | Deuda máxima por cliente; `0` = sin límite | `0` |

- **Docker:** `CREDITO_DIAS_PLAZO=15 CREDITO_MONTO_MAXIMO=20 docker compose up -d api` (en PowerShell:
  `$env:CREDITO_DIAS_PLAZO=15; $env:CREDITO_MONTO_MAXIMO=20; docker compose up -d api`).
  Los datos de prueba se cargan sin límite; si se activa un máximo, hágalo después de cargarlos.
- **Vercel:** en el proyecto de la API, *Settings → Environment Variables*, y luego volver a desplegar.

Si una venta a crédito supera el máximo, el sistema la rechaza e indica cuánto crédito le queda al cliente; la pantalla
de venta muestra el plazo, la deuda y el crédito disponible antes de confirmar.

## Nota de seguridad

En el commit `b9bc71b` de `main` se había colado código malicioso: un script ofuscado en `frontend/init`,
los scripts `dev` y `build` de `package.json` que lo ejecutaban y un bloque en `vite.config.ts` que descargaba
y ejecutaba código remoto. En la rama `agromarket-vinculacion` se eliminó. Si alguien ejecutó `npm run dev` o
`npm run build` con esa versión, debe revisar su equipo con un antivirus y cambiar sus contraseñas.

## Documentación

- [Análisis de requisitos, roles y alcance](docs/analisis-requisitos.md)
- [Casos de uso (14 del administrador y 11 del vendedor)](docs/casos-de-uso.md)
- [Flujo de ventas y compras en el backend](backend/docs/ventas-compras.md)
