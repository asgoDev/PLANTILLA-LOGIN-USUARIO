# PROJECT_CONTEXT.md — Plantilla Login & Control de Usuarios

> Contexto global sintetizado. Última actualización: 2026-11-05.
> Contrato canónico: [`backend_api_guide.md`](./backend_api_guide.md). Estado: [`MEMORY.md`](./MEMORY.md).

## 1. Qué es

Plantilla full-stack para sistemas web que necesitan autenticación JWT, control de acceso por roles, gestión de usuarios, auditoría de acciones y perfil de usuario. Es una base reutilizable, no un producto terminado.

- **Backend:** API REST en Node.js ESM + Express.
- **Frontend:** SPA en React + Vite.
- **Base de datos:** MongoDB mediante Mongoose.
- **Caché opcional:** Redis; si no está disponible, el sistema funciona sin caché.
- **Roles reales:** `admin` y `usuario`.

## 2. Roles y modelo de acceso

No hay multi-tenancy ni scoping por propietario/organización. La autorización es global por rol.

| Capacidad | `admin` | `usuario` |
|---|---|---|
| Login, refresh, logout, `/auth/me` | Sí | Sí |
| CRUD de usuarios | Sí | No (403) |
| Dashboard | Métricas implementadas | Endpoint autenticado, pero sin provider: 404 `DASHBOARD_ROLE_NOT_CONFIGURED`; la UI muestra "no disponible" |
| Auditoría | Lectura y filtros | No (403) |
| Perfil propio / contraseña | Sí | Sí |

- El backend aplica `authenticate` y `authorize('admin')` en rutas administrativas.
- Ocultar un enlace en la UI no es seguridad; toda restricción debe existir en el servidor.
- Los errores de middleware, rate limit y ruta inexistente usan el envelope `{ success: false, message, code? }` (R-07 resuelto).

## 3. Arquitectura

### 3.1 Backend (`backend/`)

Inyección de dependencias manual en `backend/src/container.js`.

```text
backend/
├── scripts/seed.js                 # Crea el primer admin
├── src/
│   ├── container.js                # Repositorios -> services -> controllers -> routes
│   ├── server.js                   # Express, middlewares globales y arranque
│   ├── infrastructure/             # database, jwt, redis
│   ├── modules/                    # auth, users, dashboard, auditoria, profile
│   ├── routes/{index.js,v1/index.js}
│   └── shared/                     # dtos, errors, middleware
├── .env.example                    # Solo nombres/placeholders
├── package.json
└── request.http                    # Local ignorado; puede contener credenciales de prueba
```

Flujo: `Route -> authenticate/authorize -> validate(Zod) -> Controller -> Service -> Repository -> Model -> DTO -> envelope`.

Versionado híbrido:

- `/api/v1/...` es la versión explícita.
- `/api/...` es el alias "latest" de la misma instancia de v1.
- `/api/health` es operacional y no está versionado.
- Un cambio incompatible debe crear `/api/v2` y decidir explícitamente el alias.

Redis es opcional: se usa para la blacklist de refresh y el cache de `GET /auth/me`; si `REDIS_URL` no existe o falla, se cae a MongoDB y consultas directas. Las estadísticas del dashboard no se cachean en Redis.

### 3.2 Frontend (`frontend/`)

```text
frontend/
├── src/
│   ├── App.jsx / main.jsx          # Rutas, verificación de sesión y providers
│   ├── components/{layout,ui}/     # Layout, guardas, topbar, botones, inputs, modales
│   ├── config/site.config.js       # Identidad de referencia (duplicada en index.html)
│   ├── hooks/                      # Queries y mutaciones por dominio
│   ├── lib/queryClient.js          # staleTime, gcTime, retry
│   ├── pages/                      # Login, Dashboard, Users, Auditoria, Profile, ChangePassword, NotFound
│   ├── services/                   # axios + servicios por módulo
│   ├── stores/                     # Zustand: auth, ui, modal
│   └── validations/                # Esquemas Zod de formularios
├── index.html                      # Identidad, fuentes y tema sin FOUC
├── vite.config.js                  # Proxy /api -> VITE_API_PROXY_TARGET o localhost:5000
└── vercel.json                     # Rewrite SPA
```

Flujo: `Componente -> hook TanStack Query -> service axios -> API -> envelope -> DTO de UI`.

- El access token viaja en `Authorization` y también puede viajar en cookie `httpOnly`.
- El refresh token viaja solo por cookie `httpOnly` con path `/api/auth`.
- El interceptor de axios renueva ante `401`, encola peticiones concurrentes y sincroniza pestañas con `BroadcastChannel`.
- `GET /api/health` informa estado de MongoDB y Redis; Mongo caído produce `503`, Redis opcional caído marca `degraded`.

## 4. Modelo de datos

### 4.1 `User`

| Campo | Tipo / regla |
|---|---|
| `nombre`, `apellido` | String, obligatorios, máximo 50 |
| `cedula` | String, única, mayúsculas, regex `^[VE]-\d{6,9}$`, inmutable desde la API |
| `fechaNacimiento` | Date, obligatoria, mayor de 18 años en validación de entrada |
| `email` | String, único, minúsculas |
| `password` | String, `select: false`, bcrypt 12 rondas |
| `debeCambiarPassword` | Boolean, default `false`; se activa para admins del seed y usuarios recién creados |
| `role` | `admin` \| `usuario`, default `usuario` |
| `estado` | `activo` \| `inactivo`, default `activo` |
| `telefono` | String opcional, formato venezolano |
| `direccion` | String opcional, máximo 200 |
| `fotoPerfil` | String opcional; URL o Data URL en modo maqueta |
| `createdAt`, `updatedAt` | Timestamps automáticos |

Índice compuesto: `{ estado: 1, role: 1 }`.

### 4.2 `TokenBlacklist` y `Auditoria`

- `TokenBlacklist`: `tokenHash` SHA-256 único; `createdAt` con TTL fijo de 28 800 s (8 h). Redis usa el TTL calculado desde `JWT_REFRESH_EXPIRES`.
- `Auditoria`: `usuario_id`, `accion`, `modulo`, `resultado`, `statusCode`, `recurso_id`, `url`, `metodo`, `ip`, `userAgent`, `detalles` y `fecha`. Índices por usuario, módulo, resultado y status.

## 5. Endpoints principales

Contrato completo, bodies, respuestas y errores: [`backend_api_guide.md`](./backend_api_guide.md).

| Método | Ruta | Acceso | Propósito |
|---|---|---|---|
| GET | `/api/health` | Público | Estado de MongoDB y Redis |
| POST | `/api/auth/login` | Público + rate limit | Iniciar sesión |
| POST | `/api/auth/refresh` | Público + rate limit | Rotar tokens |
| POST | `/api/auth/logout` | Autenticado | Revocar refresh y limpiar cookies |
| GET | `/api/auth/me` | Autenticado | Sesión actual |
| GET | `/api/users` | `admin` | Listado paginado/filtrado |
| GET | `/api/users/:id` | `admin` | Detalle |
| POST | `/api/users` | `admin` | Crear |
| PUT | `/api/users/:id` | `admin` | Actualizar |
| DELETE | `/api/users/:id` | `admin` | Desactivar (soft delete) |
| GET | `/api/dashboard/stats` | Autenticado | Métricas según provider del rol |
| GET | `/api/auditoria` | `admin` | Logs paginados/filtrados |
| GET | `/api/auditoria/modules` | `admin` | Módulos distintos |
| GET | `/api/profile` | Autenticado | Perfil propio |
| PUT | `/api/profile` | Autenticado | Actualizar datos propios |
| PUT | `/api/profile/photo` | Autenticado | Actualizar foto |
| PUT | `/api/profile/password` | Autenticado + rate limit | Cambiar contraseña |

Todas las rutas existen también bajo `/api/v1/...`, excepto `health`.

## 6. Flujos clave

### 6.1 Autenticación

1. `POST /auth/login` valida `identifier` (email o cédula) y password.
2. El servicio relee al usuario, compara con bcrypt y emite access + refresh; el access incluye `pwdChange` a partir del estado del usuario.
3. El controlador setea cookies y devuelve `user`, `accessToken` y `sessionExpiry`; el refresh no se devuelve en el body.
4. Cuando `debeCambiarPassword` es verdadero, el backend solo permite `/auth/me`, `/auth/logout` y `/profile/password`; el frontend exige `/cambiar-password`.
5. `POST /auth/refresh` verifica blacklist, valida el JWT, relee al usuario, invalida el token presentado y emite un nuevo par con el estado actual.
6. `POST /auth/logout` requiere access token, intenta blacklistear el refresh y limpia cookies.

### 6.2 Usuarios

- Solo `admin`.
- Listado con query Zod: `page >= 1`, `limit` entre 1 y 100 (default 20), enums `role` y `estado`.
- Usuarios recién creados deben cambiar la contraseña en su primer inicio.
- `DELETE` desactiva; un admin no puede desactivarse a sí mismo por ese endpoint.
- `PUT` permite cambiar `estado` y `role`; no permite cambiar `cedula` (Zod la descarta). Puede auto-degradarse (R-09).

### 6.3 Perfil

- Cualquier usuario autenticado.
- Campos editables: nombre, apellido, email, teléfono, dirección, foto.
- El cambio de contraseña exige la actual y cierra la sesión en la UI; el backend no revoca refresh tokens existentes (R-02).

### 6.4 Auditoría

- Middleware global sobre `POST`, `PUT`, `PATCH`, `DELETE`; registra éxitos y fallos, incluidos `LOGIN`, `LOGOUT` y `ACCESO_DENEGADO`.
- Excluye `/auth/refresh`.
- Sanea claves sensibles; puede contener PII no sensible (R-10).
- Escritura fire-and-forget: un fallo de auditoría no rompe la operación principal.
- En `/api/v1/...` el módulo se registra como `V1` (R-06).

### 6.5 Dashboard

- `DashboardService` delega en un provider por rol.
- Solo existe `AdminDashboardProvider`: usuarios totales, activos, inactivos y total de auditoría.
- Un rol sin provider recibe `404 DASHBOARD_ROLE_NOT_CONFIGURED`.

## 7. Rutas / pantallas

| Ruta | Pantalla | Acceso |
|---|---|---|
| `/login` | Login | Público |
| `/` | Dashboard | Autenticado; redirige a cambio obligatorio si aplica |
| `/cambiar-password` | Cambio obligatorio de contraseña | Autenticado |
| `/usuarios` | Listado de usuarios | `admin` (guarda en página) |
| `/usuarios/nuevo` | Alta de usuario | `admin` |
| `/usuarios/:id` | Edición de usuario | `admin` |
| `/auditoria` | Logs y filtros | `admin` |
| `/perfil` | Perfil y contraseña | Autenticado |
| `*` | NotFound | Público |

`ProtectedRoute` verifica autenticación y redirige al cambio obligatorio cuando `debeCambiarPassword` es verdadero; las páginas administrativas verifican el rol. Existe un enlace muerto a `/configuracion` en `TopBar` (R-17).

## 8. Entorno y operación

Comandos backend (`backend/`):

```bash
pnpm install
pnpm run seed     # Crea un admin si no existe ninguno
pnpm run dev      # node --watch src/server.js
pnpm start
```

Comandos frontend (`frontend/`):

```bash
pnpm install
pnpm run dev      # Vite en 5173
pnpm run build
pnpm run preview
```

No hay scripts de test, lint ni typecheck. No hay CI.

Variables de entorno (solo nombres). Backend: `PORT`, `NODE_ENV`, `MONGO_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES`, `JWT_REFRESH_EXPIRES`, `FRONTEND_URL`, `SEED_NOMBRE`, `SEED_APELLIDO`, `SEED_CEDULA`, `SEED_EMAIL`, `SEED_PASSWORD`, `REDIS_URL`, `REDIS_PASSWORD`, `CACHE_USER_SESSION_TTL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `RENDER`. Frontend: `VITE_API_URL`, `VITE_API_PROXY_TARGET`, `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CLOUDINARY_UPLOAD_PRESET`, `VITE_CLOUDINARY_API_KEY`.

Nunca leer ni pegar valores reales de `.env`. `backend/request.http` también es local, está ignorado y puede contener credenciales de prueba.

Puerto local por defecto: 5000 en backend, `.env.example` y proxy de Vite. `PORT` puede sobrescribirlo y `VITE_API_PROXY_TARGET` cambia el destino del proxy (R-13 resuelto). El `request.http` ignorado no se modifica.

## 9. Estado actual y límites

- Auth, usuarios, dashboard admin, auditoría y perfil están implementados.
- El rol `usuario` no tiene dashboard propio.
- No hay multi-tenancy ni aislamiento por organización.
- No hay tests automatizados ni CI.
- No hay retención/TTL de auditoría (H-06 anterior, ahora R-10).
- El access token se persiste en `localStorage` vía Zustand (R-01).
- El cambio de contraseña no revoca refresh tokens existentes (R-02).
- Las instalaciones previas deben rotar manualmente cualquier contraseña de admin de seed conocida; las cuentas existentes no se migran automáticamente (R-04, acción operativa `POR VERIFICAR`).
- Riesgos completos: [`documentacion/riesgos_pendientes.md`](./documentacion/riesgos_pendientes.md).

> El `PROJECT_CONTEXT.md` anterior fue reescrito el 2026-11-04 para reflejar el código. Su referencia a `AUDIT_ANALYSIS_REPORT.md` no resolvía porque ese archivo no existe; H-06 se conserva como R-10.

## 10. Documentos relacionados

- [`AGENTS.md`](./AGENTS.md) — reglas transversales e índice.
- [`MEMORY.md`](./MEMORY.md) — estado y decisiones vigentes.
- [`conocimiento_back.md`](./conocimiento_back.md) y [`conocimiento_front.md`](./conocimiento_front.md) — decisiones durables.
- [`backend_api_guide.md`](./backend_api_guide.md) — contrato HTTP.
- [`.agents/rules/`](./.agents/rules/) — reglas operativas.
- [`documentacion/riesgos_pendientes.md`](./documentacion/riesgos_pendientes.md) — backlog priorizado.
- [`documentacion/implementado_backend.md`](./documentacion/implementado_backend.md) y [`documentacion/implementado_frontend.md`](./documentacion/implementado_frontend.md) — historial.
