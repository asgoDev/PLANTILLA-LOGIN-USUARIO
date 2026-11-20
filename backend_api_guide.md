# Guía de API — Plantilla Login & Control de Usuarios

> Contrato HTTP vigente. Última actualización: 2026-11-05.
> Fuente de verdad: el código de `backend/src/`. Si este documento discrepa, se corrige el documento.
> Contexto del sistema, decisiones y riesgos: memoria del proyecto (Engram). Los identificadores `R-xx` citados aquí se definen allí.

---

## 1. Convenciones generales

### 1.1 URL base y versionado

- Base local: `http://localhost:5000/api` por defecto. `PORT` puede sobrescribir el puerto del backend; el proxy de Vite usa `VITE_API_PROXY_TARGET` o `http://localhost:5000`.
- Producción: la URL configurada en `VITE_API_URL`, terminada en `/api`.
- `/api/v1/...` es la versión explícita.
- `/api/...` es el alias "latest" de v1.
- `/api/health` es la única ruta operacional no versionada.

### 1.2 Formato

- `Content-Type: application/json`.
- Body máximo: 1 MB.
- Fechas de entrada de usuario: `YYYY-MM-DD`; fechas de respuesta: ISO 8601.

### 1.3 Autenticación

Dos mecanismos equivalentes:

1. `Authorization: Bearer <accessToken>` (prioridad).
2. Cookie `accessToken` (`httpOnly`).

El refresh token viaja en la cookie `httpOnly` `refreshToken`, limitada al path `/api/auth`. El login no devuelve el refresh token en el body. `POST /auth/refresh` también acepta `refreshToken` en el body como fallback, pero el flujo oficial usa cookie.

Cookies emitidas en login/refresh:

| Cookie | httpOnly | Path | Duración |
|---|---|---|---|
| `accessToken` | Sí | `/` | `JWT_ACCESS_EXPIRES` (15 min por defecto) |
| `refreshToken` | Sí | `/api/auth` | `JWT_REFRESH_EXPIRES` (8 h por defecto) |
| `sessionExpiry` | No | `/` | Igual al refresh token |

En producción o con `RENDER=true`: `secure: true` y `sameSite: 'none'`. En desarrollo: `sameSite: 'lax'`.

### 1.4 Roles

Roles reales: `admin` y `usuario`. No hay multi-tenancy ni scoping por propietario.

| Módulo | `admin` | `usuario` |
|---|---|---|
| Auth | Sí | Sí |
| Usuarios | CRUD total | 403 |
| Dashboard | Provider admin | 404 si no hay provider para su rol |
| Auditoría | Lectura | 403 |
| Perfil | Propio | Propio |

La matriz canónica está en [`AGENTS.md`](./AGENTS.md) §3.1. La autorización se aplica en el servidor.

### 1.5 Envelope de respuesta

Respuesta simple:

```json
{
  "success": true,
  "message": "Mensaje opcional",
  "data": {}
}
```

Respuesta paginada:

```json
{
  "success": true,
  "data": [],
  "pagination": {
    "total": 0,
    "page": 1,
    "limit": 20,
    "pages": 0
  }
}
```

Error estándar del `errorHandler`:

```json
{
  "success": false,
  "message": "Descripción",
  "code": "CODIGO_OPCIONAL",
  "errors": [{ "campo": "email", "mensaje": "Correo inválido" }]
}
```

`errors` solo aparece en errores de validación. Los rechazos de `authenticate`, `authorize`, rate limit y el 404 de ruta usan también este envelope estándar (R-07 resuelto).

### 1.6 Rate limits

| Ámbito | Límite | Ventana |
|---|---|---|
| API general `/api` | 200 peticiones/IP | 15 min |
| Login y refresh | 10 peticiones/IP | 15 min |
| Cambio de contraseña | 5 peticiones/IP | 15 min |

Con Redis disponible se usa `rate-limit-redis`; sin Redis, memoria del proceso.

---

## 2. Health check

### `GET /api/health`

- **Acceso:** público.
- **Versión:** solo sin versionar; `/api/v1/health` no existe.
- **Respuesta 200:** MongoDB está disponible; Redis aparece como `up`, `disabled` o `down`.

```json
{
  "status": "ok",
  "timestamp": "<fecha ISO 8601>",
  "checks": {
    "mongodb": "up",
    "redis": "disabled"
  }
}
```

- **HTTP 200:** MongoDB está disponible. Si Redis está configurado pero no responde, `status` es `degraded`; si Redis no está configurado, figura como `disabled`.
- **HTTP 503:** MongoDB no responde; `status` es `error`.
- Comprueba MongoDB y Redis en paralelo, con timeout de 2 segundos por dependencia. No expone mensajes, hosts ni credenciales.

---

## 3. Autenticación (`/api/auth`)

### 3.1 `POST /api/auth/login`

- **Acceso:** público.
- **Rate limit:** `authLimiter` (10/15 min).
- **Body:**

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| `identifier` | string | Sí | Email válido o cédula `V-`/`E-` con 6 a 9 dígitos |
| `password` | string | Sí | Mínimo 8 caracteres |

- **Respuesta 200:**

```json
{
  "success": true,
  "message": "Inicio de sesión exitoso",
  "data": {
    "user": {
      "id": "66f000000000000000000001",
      "nombre": "Usuario",
      "apellido": "Ejemplo",
      "email": "usuario@example.com",
      "role": "admin",
      "fotoPerfil": null,
      "debeCambiarPassword": false
    },
    "accessToken": "<jwt>",
    "sessionExpiry": 1762344000000
  }
}
```

- **Efectos:** setea las tres cookies descritas.
- **Errores:** `400` validación Zod; `401 INVALID_CREDENTIALS`; `403 ACCOUNT_DISABLED`; `429 RATE_LIMITED`.
- **Cambio obligatorio:** el admin del seed y los usuarios creados por un admin reciben `debeCambiarPassword: true`. Hasta completar `PUT /profile/password`, el access token solo permite `GET /auth/me`, `POST /auth/logout` y `PUT /profile/password`; el servidor rechaza las demás rutas protegidas con `403 PASSWORD_CHANGE_REQUIRED`.

### 3.2 `POST /api/auth/refresh`

- **Acceso:** público con refresh token válido.
- **Rate limit:** `authLimiter`.
- **Body opcional:** `{ "refreshToken": "<jwt>" }`. Si no viene, se usa la cookie.
- **Flujo:** comprueba blacklist (Redis y MongoDB), verifica el JWT, relee al usuario, invalida el token presentado y emite un par nuevo.
- **Respuesta 200:**

```json
{
  "success": true,
  "message": "Token renovado exitosamente",
  "data": {
    "accessToken": "<jwt>",
    "sessionExpiry": 1762344000000
  }
}
```

- **Efectos:** setea cookies nuevas.
- **Errores:** `401 MISSING_REFRESH_TOKEN`, `401 REVOKED_REFRESH_TOKEN`, `401 INVALID_REFRESH_TOKEN`, `401 USER_UNAVAILABLE`; `429 RATE_LIMITED`.
- **Trampa:** si la rotación falla después de invalidar, el cliente debe volver a iniciar sesión.

### 3.3 `POST /api/auth/logout`

- **Acceso:** autenticado (`Authorization` o cookie).
- **Body opcional:** `{ "refreshToken": "<jwt>" }`.
- **Flujo:** intenta invalidar el refresh token; limpia cookies.
- **Respuesta 200:**

```json
{
  "success": true,
  "message": "Sesión cerrada exitosamente",
  "data": null
}
```

- **Errores:** `401 AUTH_TOKEN_MISSING` si falta el access token; `401 AUTH_TOKEN_INVALID` si es inválido o expiró.
- **Trampa:** si la escritura en blacklist falla, el controlador loguea el error y responde éxito (R-19).

### 3.4 `GET /api/auth/me`

- **Acceso:** autenticado.
- **Cache:** Redis, `CACHE_USER_SESSION_TTL` (300 s por defecto).
- **Respuesta 200:**

```json
{
  "success": true,
  "data": {
    "id": "66f000000000000000000001",
    "nombre": "Usuario",
    "apellido": "Ejemplo",
    "email": "usuario@example.com",
    "role": "admin",
    "fotoPerfil": null,
    "debeCambiarPassword": false
  }
}
```

- **Errores:** `401 AUTH_TOKEN_MISSING`/`AUTH_TOKEN_INVALID`; `404 USER_NOT_FOUND`.
- No incluye cédula, estado, fecha de nacimiento ni timestamps. `debeCambiarPassword` indica si la sesión está restringida al flujo de cambio obligatorio.

---

## 4. Usuarios (`/api/users`)

Todos los endpoints requieren `authenticate` + `authorize('admin')`.

### DTO de usuario

```json
{
  "id": "66f000000000000000000001",
  "nombre": "Usuario",
  "apellido": "Ejemplo",
  "cedula": "V-12345678",
  "fechaNacimiento": "1990-01-01T00:00:00.000Z",
  "email": "usuario@example.com",
  "role": "usuario",
  "estado": "activo",
  "telefono": "0412-1234567",
  "direccion": "Dirección de ejemplo",
  "fotoPerfil": null,
  "createdAt": "2026-11-04T12:00:00.000Z",
  "updatedAt": "2026-11-04T12:00:00.000Z"
}
```

### 4.1 `GET /api/users`

- **Query:**

| Parámetro | Tipo | Default | Regla |
|---|---|---|---|
| `page` | entero | 1 | Mínimo 1; se valida con Zod |
| `limit` | entero | 20 | Entre 1 y 100 |
| `role` | string | — | `admin` o `usuario` |
| `estado` | string | — | `activo` o `inactivo` |

- **Respuesta 200:** envelope paginado con array de DTO de usuario.
- **Orden:** `createdAt` descendente.
- **Errores:** `400` validación de query; `401 AUTH_TOKEN_MISSING`/`AUTH_TOKEN_INVALID`; `403 FORBIDDEN`.

### 4.2 `GET /api/users/:id`

- **Respuesta 200:** `{ success: true, data: <DTO> }`.
- **Errores:** `400 INVALID_USER_ID`; `401 AUTH_TOKEN_MISSING`/`AUTH_TOKEN_INVALID`; `403 FORBIDDEN`; `404 USER_NOT_FOUND`.

### 4.3 `POST /api/users`

- **Body:**

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| `nombre` | string | Sí | 1 a 50, trim |
| `apellido` | string | Sí | 1 a 50, trim |
| `cedula` | string | Sí | `^[VE]-\d{6,9}$`, se normaliza a mayúsculas |
| `fechaNacimiento` | string | Sí | `YYYY-MM-DD`, edad >= 18 |
| `email` | string | Sí | Email válido, minúsculas |
| `password` | string | Sí | Mínimo 8, minúscula, mayúscula y número |
| `role` | string | No | `admin` \| `usuario`; default del modelo `usuario` |
| `telefono` | string \| null | No | `04XX-XXXXXXX` o `02XX-XXXXXXX` |
| `direccion` | string \| null | No | Máximo 200 |
| `estado` | string | No | `activo` \| `inactivo`; default `activo` |

- **Respuesta 201:** `{ success: true, message: "Usuario creado exitosamente", data: <DTO> }`.
- **Errores:** `400` validación; `401 AUTH_TOKEN_MISSING`/`AUTH_TOKEN_INVALID`; `403 FORBIDDEN`; `409` cédula/email duplicado.
- **Efecto:** el usuario nuevo debe cambiar la contraseña en su primer inicio de sesión.

### 4.4 `PUT /api/users/:id`

- **Body:** todos los campos de creación son opcionales, excepto `cedula`, que no está permitida y Zod la descarta. Debe enviarse al menos un campo. `password` es opcional y, si se envía, se hashea con el hook del modelo.
- **Respuesta 200:** `{ success: true, message: "Usuario actualizado exitosamente", data: <DTO> }`.
- **Errores:** `400` validación o ID inválido; `401 AUTH_TOKEN_MISSING`/`AUTH_TOKEN_INVALID`; `403 FORBIDDEN`; `404`; `409` duplicado.
- **Trampa:** permite cambiar `role` y `estado` del propio admin; solo `DELETE` protege la auto-desactivación (R-09).

### 4.5 `DELETE /api/users/:id`

- **Efecto:** soft delete; setea `estado = 'inactivo'`.
- **Respuesta 200:** `{ success: true, message: "Usuario desactivado exitosamente", data: <DTO> }`.
- **Errores:** `400 SELF_DEACTIVATION` si el ID es el usuario autenticado; `400 INVALID_USER_ID`; `401 AUTH_TOKEN_MISSING`/`AUTH_TOKEN_INVALID`; `403 FORBIDDEN`; `404 USER_NOT_FOUND`.
- No borra el documento ni revoca refresh tokens existentes.

---

## 5. Dashboard (`/api/dashboard`)

### `GET /api/dashboard/stats`

- **Acceso:** cualquier usuario autenticado.
- **Comportamiento:** el service busca un provider por `req.user.role`.
- **Solo existe `admin`:**

```json
{
  "success": true,
  "data": {
    "usersCount": 10,
    "activeUsersCount": 8,
    "inactiveUsersCount": 2,
    "auditCount": 250
  }
}
```

- **Rol sin provider:** `404` con `{ success: false, message: "Dashboard no configurado para rol: usuario", code: "DASHBOARD_ROLE_NOT_CONFIGURED" }`.
- **Errores:** `401`, `404 DASHBOARD_ROLE_NOT_CONFIGURED`.
- No hay caché de estadísticas en Redis en la implementación actual.

---

## 6. Auditoría (`/api/auditoria`)

Requiere `authenticate` + `authorize('admin')`.

### 6.1 `GET /api/auditoria`

- **Query:**

| Parámetro | Tipo | Default | Regla |
|---|---|---|---|
| `page` | number | 1 | — |
| `limit` | number | 50 | Máximo 100 aplicado en controller |
| `usuario_id` | string | — | ObjectId exacto o búsqueda por nombre/apellido/email/cédula (regex escapado) |
| `modulo` | string | — | Se normaliza a mayúsculas |
| `accion` | string | — | `CREAR`, `ACTUALIZAR`, `ELIMINAR`, `LOGIN`, `LOGOUT`, `ACCESO_DENEGADO` |
| `resultado` | string | — | `EXITOSO`, `FALLIDO` |
| `desde` | ISO date | — | Límite inferior de `fecha` |
| `hasta` | ISO date | — | Límite superior; se ajusta a 23:59:59.999 UTC |

- **Respuesta 200:** envelope paginado; orden `fecha` descendente.
- **DTO de log:**

```json
{
  "id": "66f000000000000000000010",
  "modulo": "USERS",
  "accion": "CREAR",
  "resultado": "EXITOSO",
  "statusCode": 201,
  "metodo": "POST",
  "url": "/api/users",
  "recurso_id": "66f000000000000000000001",
  "usuario": {
    "id": "66f000000000000000000002",
    "nombre": "Admin",
    "apellido": "Ejemplo",
    "email": "admin@example.com",
    "cedula": "V-12345678"
  },
  "ip": "::1",
  "userAgent": "Mozilla/5.0",
  "detalles": { "body": { "nombre": "Usuario" } },
  "fecha": "2026-11-04T12:00:00.000Z"
}
```

- `usuario` puede ser `null` o `{ "id": "..." }` si no se pobló.
- **Trampa:** en rutas `/api/v1/...` el `modulo` se registra como `V1`, y con query string puede incluirlo (R-06).

### 6.2 `GET /api/auditoria/modules`

- **Respuesta 200:**

```json
{
  "success": true,
  "data": ["AUTH", "PROFILE", "USERS"]
}
```

- Lista los valores distintos de `modulo`, ordenados.
- **Errores:** `401`, `403`.

---

## 7. Perfil (`/api/profile`)

Requiere autenticación; no requiere rol admin.

### 7.1 `GET /api/profile`

- **Respuesta 200:** `{ success: true, data: <DTO de usuario completo> }`.
- Incluye cédula, fecha de nacimiento, estado, teléfono, dirección, foto y timestamps.
- **Errores:** `401`; `404 USER_NOT_FOUND`.

### 7.2 `PUT /api/profile`

- **Body opcional (todos):**

| Campo | Tipo | Regla |
|---|---|---|
| `nombre` | string | 2 a 50 |
| `apellido` | string | 2 a 50 |
| `email` | string | Email válido; único |
| `telefono` | string \| null | Formato venezolano o `""` -> `null` |
| `direccion` | string \| null | Máximo 200 o `""` -> `null` |
| `fotoPerfil` | string \| null | URL si se valida en frontend; backend acepta string |

- **Respuesta 200:** `{ success: true, message: "Perfil actualizado exitosamente", data: <DTO> }`.
- **Errores:** `400` validación; `401`; `404`; `409 EMAIL_ALREADY_EXISTS`.
- No permite cambiar `role`, `estado`, `cedula` ni `password` por esta ruta.

### 7.3 `PUT /api/profile/photo`

- **Body:** `{ "fotoPerfil": "<string|null>" }`.
- **Respuesta 200:** `{ success: true, message: "Foto de perfil actualizada exitosamente", data: <DTO> }`.
- **Validación:** el schema acepta cualquier string, `""` o `null`; no exige URL (R-11).
- **Errores:** `401`; `404`.

### 7.4 `PUT /api/profile/password`

- **Rate limit:** `passwordChangeLimiter` (5/15 min).
- **Body:**

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| `currentPassword` | string | Sí | Mínimo 8 |
| `newPassword` | string | Sí | Mínimo 8, minúscula, mayúscula y número; distinta de la actual |
| `confirmPassword` | string | Sí | Igual a `newPassword` |

- **Respuesta 200:** `{ success: true, message: "Contraseña actualizada exitosamente", data: null }`.
- **Errores:** `400` validación; `401 INVALID_CURRENT_PASSWORD`; `404 USER_NOT_FOUND`; `429 RATE_LIMITED`. Otras rutas protegidas responden `403 PASSWORD_CHANGE_REQUIRED` mientras se exige el cambio.
- **Efecto:** invalida el cache de sesión y quita la marca de cambio obligatorio. No revoca refresh tokens existentes (R-02).
- **UI:** en el flujo obligatorio, cierra sesión inmediatamente y requiere un nuevo login; en el cambio voluntario del perfil, conserva el countdown existente.

---

## 8. Matriz de roles por endpoint

| Endpoint | Público | `usuario` | `admin` |
|---|---|---|---|
| `GET /health` | Sí | Sí | Sí |
| `POST /auth/login` | Sí | — | — |
| `POST /auth/refresh` | Token | Token | Token |
| `POST /auth/logout` | No | Sí | Sí |
| `GET /auth/me` | No | Sí | Sí |
| `GET/POST/PUT/DELETE /users` | No | No | Sí |
| `GET /dashboard/stats` | No | 404 sin provider | Sí |
| `GET /auditoria` y `/modules` | No | No | Sí |
| `GET/PUT /profile` | No | Sí | Sí |
| `PUT /profile/photo` | No | Sí | Sí |
| `PUT /profile/password` | No | Sí | Sí |

---

## 9. Códigos de error

| HTTP | Código | Origen |
|---|---|---|
| 400 | `INVALID_USER_ID` | ID no válido en repositorio de usuarios |
| 400 | `SELF_DEACTIVATION` | Admin intenta desactivarse por DELETE |
| 400 | — | Zod, Mongoose ValidationError, CastError, JSON malformado |
| 401 | `INVALID_CREDENTIALS` | Login |
| 401 | `MISSING_REFRESH_TOKEN` | Refresh sin token |
| 401 | `REVOKED_REFRESH_TOKEN` | Refresh en blacklist |
| 401 | `INVALID_REFRESH_TOKEN` | Firma/expiración inválida |
| 401 | `USER_UNAVAILABLE` | Refresh de usuario inexistente/inactivo |
| 401 | `INVALID_CURRENT_PASSWORD` | Cambio de contraseña |
| 401 | `AUTH_TOKEN_MISSING` | Falta el access token |
| 401 | `AUTH_TOKEN_INVALID` | Access token inválido o expirado |
| 403 | `ACCOUNT_DISABLED` | Login de cuenta inactiva |
| 403 | `FORBIDDEN` | `authorize` sin rol permitido |
| 403 | `PASSWORD_CHANGE_REQUIRED` | La sesión debe cambiar la contraseña antes de acceder a otras rutas |
| 404 | `USER_NOT_FOUND` | Usuario inexistente |
| 404 | `DASHBOARD_ROLE_NOT_CONFIGURED` | Rol sin provider |
| 404 | `ROUTE_NOT_FOUND` | Ruta inexistente |
| 409 | — | Duplicado Mongoose |
| 409 | `EMAIL_ALREADY_EXISTS` | Perfil con email de otro usuario |
| 429 | `RATE_LIMITED` | Rate limit |
| 500 | — | Error no controlado |

---

## 10. Estructura de carpetas del backend

```text
backend/src/
├── container.js
├── server.js
├── infrastructure/{database,jwt,redis}/
├── modules/{auth,users,dashboard,auditoria,profile}/
├── routes/{index.js,v1/index.js}
└── shared/{dtos,errors,middleware}/
```

- `modules/*/` contiene controller, service, repository/model, routes y validation cuando aplica.
- `shared/dtos/` define los contratos de salida.
- `shared/middleware/` contiene auth, audit, errorHandler, security y validate.

---

## 11. Documentos relacionados

- [`AGENTS.md`](./AGENTS.md) — reglas obligatorias y punto de entrada.
- [`README.md`](./README.md) — instalación y descripción del proyecto.
- Memoria del proyecto (Engram) — arquitectura, decisiones, trampas, riesgos R-01..R-22 e historial.

> Los identificadores `R-xx` de esta guía son etiquetas históricas: su definición y estado vigente están en la memoria del proyecto, no en archivos del repositorio.
