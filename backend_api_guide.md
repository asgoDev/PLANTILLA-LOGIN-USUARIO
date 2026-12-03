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

> Esta sección describe el contrato de la rama `feat/better-auth`: sesión por cookie de Better Auth, sin JWT y sin endpoint de refresh.

Un solo mecanismo: la cookie de sesión `HttpOnly` que emite el login. No hay `Authorization: Bearer` ni `accessToken`; el cliente no puede leer ningún token.

| Cookie | httpOnly | Path | Duración |
|---|---|---|---|
| `better-auth.session_token` (en producción `__Secure-better-auth.session_token`) | Sí | `/` | 8 h fijas (`Max-Age=28800`) |

- `SameSite=Lax`. `Secure` se activa cuando `BETTER_AUTH_URL` es `https` (en producción el nombre lleva el prefijo `__Secure-`).
- La sesión **no** se renueva de forma deslizante: dura 8 h desde el login y después hay que volver a autenticarse.
- Una sola sesión activa por usuario: un login nuevo revoca el anterior.
- El cliente debe enviar las peticiones con credenciales (`withCredentials: true`) y no puede leer ni almacenar el token: el estado de sesión se consulta en `GET /auth/me`.
- CSRF: los wrappers mutantes validan la cabecera `Origin` contra `FRONTEND_URL`/`BETTER_AUTH_URL` y responden `403 INVALID_ORIGIN` sin emitir cookie cuando no es de confianza.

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
| Login (`POST /auth/login`) | 10 peticiones/IP | 15 min |
| Cambio de contraseña | 5 peticiones/IP | 15 min |

Con Redis disponible se usa `rate-limit-redis`; sin Redis, memoria del proceso. El rate limit propio de Better Auth está desactivado: la única capa es esta.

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

> Esta sección describe el contrato de la rama `feat/better-auth`: `login`, `logout`, `me` y `capabilities`, con sesión por cookie. No existen `/auth/refresh` ni `/auth/sign-up/email` (responden `404 ROUTE_NOT_FOUND`) y no se monta ningún otro endpoint de la librería.

### 3.1 `POST /api/auth/login`

- **Acceso:** público.
- **Rate limit:** `authLimiter` (10/15 min).
- **Body:**

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| `identifier` | string | Sí | Email válido o cédula `V-`/`E-` con 6 a 9 dígitos. Solo dígitos se interpreta como `V-<dígitos>`; el email se normaliza a minúsculas |
| `password` | string | Sí | Mínimo 8 caracteres |

- **Respuesta 200:**

```json
{
  "success": true,
  "message": "Inicio de sesión exitoso",
  "data": {
    "user": {
      "id": "b98963aeafb408fcb42fdbfdd90e6e4a",
      "nombre": "Usuario",
      "apellido": "Ejemplo",
      "email": "usuario@example.com",
      "role": "admin",
      "fotoPerfil": null,
      "debeCambiarPassword": false
    },
    "sessionExpiry": 1762344000000
  }
}
```

- **`id`:** String de 32 caracteres alfanuméricos, nunca un `ObjectId`.
- **Sin credenciales en el cuerpo:** no hay `accessToken`, `refreshToken` ni `token`.
- **Efectos:** setea la cookie de sesión descrita en §1.3.
- **Errores:** `400` validación Zod; `401 INVALID_CREDENTIALS` (mismo mensaje si la cuenta no existe o la contraseña es incorrecta); `403 ACCOUNT_DISABLED` solo con credenciales válidas; `403 INVALID_ORIGIN` si el `Origin` no es de confianza; `429 RATE_LIMITED`.
- **Cambio obligatorio:** el admin del seed y los usuarios creados por un admin reciben `debeCambiarPassword: true`. Mientras esté activo, la sesión solo permite `GET /auth/me`, `POST /auth/logout` y `PUT /profile/password`; el resto de rutas protegidas responde `403 PASSWORD_CHANGE_REQUIRED`.

### 3.2 `GET /api/auth/capabilities`

- **Acceso:** público, sin autenticación y sin PII.
- **Respuesta 200:**

```json
{
  "success": true,
  "data": { "emailEnabled": false, "recoveryEnabled": false }
}
```

- `emailEnabled` deriva de `AUTH_EMAIL_ENABLED`; `recoveryEnabled` exige además un transporte de correo real y las rutas de recuperación montadas. Ambas se resuelven en el servidor (nunca en una variable de build) y describen lo que la API puede servir de verdad.
- Mientras no haya transporte de correo, `recoveryEnabled` es `false` y `POST /auth/forgot-password` / `POST /auth/reset-password` responden `404 ROUTE_NOT_FOUND`.

### 3.3 `POST /api/auth/logout`

- **Acceso:** autenticado (cookie de sesión).
- **Body:** ninguno.
- **Flujo:** revoca la sesión en Better Auth y devuelve la cookie de sesión expirada (`Max-Age=0`).
- **Respuesta 200:**

```json
{
  "success": true,
  "message": "Sesión cerrada exitosamente",
  "data": null
}
```

- **Errores:** `401 AUTH_TOKEN_MISSING` sin cookie de sesión; `401 AUTH_TOKEN_INVALID` si la sesión no existe o expiró; `403 INVALID_ORIGIN` con `Origin` no confiable (no se revoca nada en ese caso).

### 3.4 `GET /api/auth/me`

- **Acceso:** autenticado (cookie de sesión).
- **Sin caché:** la compuerta lee el usuario en cada petición, así que la revocación por cambio de rol, estado o contraseña es inmediata.
- **Respuesta 200:**

```json
{
  "success": true,
  "data": {
    "id": "b98963aeafb408fcb42fdbfdd90e6e4a",
    "nombre": "Usuario",
    "apellido": "Ejemplo",
    "email": "usuario@example.com",
    "role": "admin",
    "fotoPerfil": null,
    "debeCambiarPassword": false
  }
}
```

- **Errores:** `401 AUTH_TOKEN_MISSING`/`AUTH_TOKEN_INVALID`; `401 SESSION_EXPIRED` si la sesión caducó; `403 ACCOUNT_DISABLED` si la cuenta fue desactivada.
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
| `modoAlta` | string | No | `password` \| `invitacion`; default `password` |
| `password` | string | Solo con `modoAlta: password` | Mínimo 8, minúscula, mayúscula y número. Prohibida en `invitacion` |
| `role` | string | No | `admin` \| `usuario`; default del modelo `usuario` |
| `telefono` | string \| null | No | `04XX-XXXXXXX` o `02XX-XXXXXXX` |
| `direccion` | string \| null | No | Máximo 200 |
| `estado` | string | No | `activo` \| `inactivo`; default `activo` |

- **Respuesta 201:** `{ success: true, message: "Usuario creado exitosamente", data: <DTO> }`.
- **Errores:** `400` validación (incluye `400 INVALID_PASSWORD_POLICY` si la contraseña no cumple la política); `401 AUTH_TOKEN_MISSING`/`AUTH_TOKEN_INVALID`; `403 FORBIDDEN`; `409 CEDULA_ALREADY_EXISTS`/`EMAIL_ALREADY_EXISTS`; `409 EMAIL_NOT_CONFIGURED` si se pide `invitacion` con el correo apagado (no se crea ningún documento); `500 INVITATION_SEND_FAILED` si el transporte no confirma el envío (el alta se revierte y no queda usuario).
- **Efecto:** el usuario nuevo debe cambiar la contraseña en su primer inicio de sesión. En `invitacion` la cuenta queda sin contraseña y `emailVerified: false` hasta que la persona la establezca.

### 4.4 `PUT /api/users/:id`

- **Body:** todos los campos de creación son opcionales, excepto `cedula` y `password`, que **no están permitidos**: Zod los rechaza con `400` de validación (la contraseña se cambia por `reset-password` o por el propio usuario). Debe enviarse al menos un campo.
- **Respuesta 200:** `{ success: true, message: "Usuario actualizado exitosamente", data: <DTO> }`.
- **Errores:** `400` validación o `400 INVALID_USER_ID`; `401 AUTH_TOKEN_MISSING`/`AUTH_TOKEN_INVALID`; `403 FORBIDDEN`; `404 USER_NOT_FOUND`; `409` duplicado.
- **Efecto:** un cambio de `role` o `estado` revoca las sesiones del usuario en la misma operación (la revocación se intenta antes de guardar).
- **Trampa:** permite cambiar `role` y `estado` del propio admin; solo `DELETE` protege la auto-desactivación (R-09).

### 4.5 `DELETE /api/users/:id`

- **Efecto:** soft delete; setea `estado = 'inactivo'`.
- **Respuesta 200:** `{ success: true, message: "Usuario desactivado exitosamente", data: <DTO> }`.
- **Errores:** `400 SELF_DEACTIVATION` si el ID es el usuario autenticado; `400 INVALID_USER_ID`; `401 AUTH_TOKEN_MISSING`/`AUTH_TOKEN_INVALID`; `403 FORBIDDEN`; `404 USER_NOT_FOUND`.
- No borra el documento y revoca todas las sesiones del usuario en la misma operación.

### 4.6 `POST /api/users/:id/reset-password`

- **Body:**

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| `modo` | string | No | `temporal` (default) \| `enlace` |

- **`temporal`:** genera una contraseña aleatoria que cumple la política, revoca todas las sesiones, marca `debeCambiarPassword: true` y la devuelve **una sola vez** en la respuesta. No se guarda en claro, no se registra y no se audita.
- **`enlace`:** envía un enlace de un solo uso por correo; exige la costura de correo activa (`409 EMAIL_NOT_CONFIGURED` si no lo está).
- **Respuesta 200:** `{ success: true, message: "...", data: { "passwordTemporal": "..." } }` en modo `temporal`; `data: {}` en modo `enlace`.
- **Errores:** `400` validación o `400 INVALID_PASSWORD_POLICY`; `400 INVALID_USER_ID`; `401`; `403 FORBIDDEN`; `404 USER_NOT_FOUND`; `409 EMAIL_NOT_CONFIGURED`; `500 SESSION_REVOKE_FAILED` si la revocación previa falla (entonces la contraseña no cambia).

### 4.7 `POST /api/users/:id/revoke-sessions`

- **Body:** ninguno.
- **Efecto:** revoca todas las sesiones del usuario; el middleware de auditoría registra `SESSION_REVOKE`.
- **Respuesta 200:** `{ success: true, message: "Sesiones revocadas exitosamente", data: null }`.
- **Errores:** `400 INVALID_USER_ID`; `401 AUTH_TOKEN_MISSING`/`AUTH_TOKEN_INVALID`; `403 FORBIDDEN`; `404 USER_NOT_FOUND`; `500 SESSION_REVOKE_FAILED` si falla la revocación en el servidor.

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
| `usuario_id` | string | — | Id String de 32 caracteres alfanuméricos, o búsqueda por nombre/apellido/email/cédula (regex escapado). Cualquier otro formato se trata como término de búsqueda: nunca responde 500 por conversión |
| `modulo` | string | — | Se normaliza a mayúsculas |
| `accion` | string | — | `CREAR`, `ACTUALIZAR`, `ELIMINAR`, `LOGIN`, `LOGOUT`, `ACCESO_DENEGADO`, `PASSWORD_CHANGE`, `SESSION_REVOKE` |
| `resultado` | string | — | `EXITOSO`, `FALLIDO` |
| `desde` | ISO date | — | Límite inferior de `fecha` |
| `hasta` | ISO date | — | Límite superior; se ajusta a 23:59:59.999 UTC |

- **Respuesta 200:** envelope paginado; orden `fecha` descendente.
- **DTO de log:**

```json
{
  "id": "66f000000000000000000010",
  "modulo": "PROFILE",
  "accion": "PASSWORD_CHANGE",
  "resultado": "EXITOSO",
  "statusCode": 200,
  "metodo": "PUT",
  "url": "/api/profile/password",
  "recurso_id": null,
  "usuario": {
    "id": "a1b2c3d4e5f60718293a4b5c6d7e8f90",
    "nombre": "Ana",
    "apellido": "Perez",
    "email": "ana@example.com",
    "cedula": "V-2233445"
  },
  "ip": "::1",
  "userAgent": "Mozilla/5.0",
  "detalles": {
    "body": {
      "currentPassword": "[PROTEGIDO]",
      "newPassword": "[PROTEGIDO]",
      "confirmPassword": "[PROTEGIDO]"
    },
    "origin": "self"
  },
  "fecha": "2026-11-04T12:00:00.000Z"
}
```

- `usuario_id` es String: el id que emite better-auth (32 caracteres alfanuméricos). `usuario` puede ser `null` o `{ "id": "..." }` si no se pobló; el `_id` nunca se expone.
- `detalles.body` es el body del request con secretos y PII sustituidos por `[PROTEGIDO]` (contraseñas, tokens, `email`, `cedula`, recursivo y sin distinguir mayúsculas). Si queda vacío no se persiste la clave (`minimize`).
- `detalles.origin`: `'self'` en `PUT /api/profile/password`, `'admin-reset'` en `POST /api/users/:id/reset-password`.
- `SESSION_REVOKE`: `POST /api/users/:id/revoke-sessions` (lo audita el admin; `recurso_id` es el usuario revocado) y el login que invalida una sesión previa (`detalles.motivo = 'nuevo-login'`, `detalles.revocadas` = número de sesiones borradas).
- Un fallo de escritura de auditoría nunca altera la respuesta de la operación principal.
- **Trampa:** en rutas `/api/v1/...` el `modulo` se registra como `V1`, y con query string puede incluirlo (R-06). La acción auditada, en cambio, se resuelve con la ruta normalizada (`/api/v1/profile/password` produce `PASSWORD_CHANGE`).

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
| `telefono` | string \| null | Formato venezolano o `""` -> `null` |
| `direccion` | string \| null | Máximo 200 o `""` -> `null` |
| `fotoPerfil` | string \| null | URL si se valida en frontend; backend acepta string |

- **Respuesta 200:** `{ success: true, message: "Perfil actualizado exitosamente", data: <DTO> }`.
- **Errores:** `400` validación; `401`; `404`.
- `email` **no** está permitido: el schema lo rechaza con `400` de validación (la identidad solo la cambia un admin). Tampoco permite cambiar `role`, `estado`, `cedula` ni `password` por esta ruta.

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

- **Respuesta 200:** `{ success: true, message: "Contraseña actualizada exitosamente", data: null }`. La respuesta renueva la cookie de sesión.
- **Errores:** `400` validación o `400 INVALID_PASSWORD_POLICY`; `401 INVALID_CURRENT_PASSWORD`; `401` de sesión; `404 USER_NOT_FOUND`; `429 RATE_LIMITED`. Otras rutas protegidas responden `403 PASSWORD_CHANGE_REQUIRED` mientras se exige el cambio.
- **Efecto:** el cambio se ejecuta en Better Auth, revoca **todas** las sesiones del usuario y emite una sesión nueva (R-02 resuelto); quita la marca de cambio obligatorio.
- **UI:** el cliente debe seguir usando la cookie renovada que devuelve esta respuesta.

---

## 8. Matriz de roles por endpoint

| Endpoint | Público | `usuario` | `admin` |
|---|---|---|---|
| `GET /health` | Sí | Sí | Sí |
| `GET /auth/capabilities` | Sí | Sí | Sí |
| `POST /auth/login` | Sí | — | — |
| `POST /auth/logout` | No | Sí | Sí |
| `GET /auth/me` | No | Sí | Sí |
| `GET/POST/PUT/DELETE /users` | No | No | Sí |
| `POST /users/:id/reset-password` | No | No | Sí |
| `POST /users/:id/revoke-sessions` | No | No | Sí |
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
| 400 | `INVALID_PASSWORD_POLICY` | Contraseña fuera de la política (alta, reset y cambio) |
| 400 | — | Zod, Mongoose ValidationError, JSON malformado |
| 401 | `INVALID_CREDENTIALS` | Login (cuenta inexistente o contraseña incorrecta) |
| 401 | `INVALID_CURRENT_PASSWORD` | Cambio de contraseña |
| 401 | `AUTH_TOKEN_MISSING` | Sin cookie de sesión |
| 401 | `AUTH_TOKEN_INVALID` | Sesión inexistente o inválida |
| 401 | `SESSION_EXPIRED` | Sesión caducada (8 h) |
| 403 | `ACCOUNT_DISABLED` | Login con credenciales válidas de cuenta inactiva, o compuerta sobre cuenta desactivada |
| 403 | `FORBIDDEN` | `authorize` sin rol permitido |
| 403 | `INVALID_ORIGIN` | `Origin` no confiable en un wrapper mutante |
| 403 | `PASSWORD_CHANGE_REQUIRED` | La sesión debe cambiar la contraseña antes de acceder a otras rutas |
| 404 | `USER_NOT_FOUND` | Usuario inexistente |
| 404 | `DASHBOARD_ROLE_NOT_CONFIGURED` | Rol sin provider |
| 404 | `ROUTE_NOT_FOUND` | Ruta inexistente (incluye `refresh`, `sign-up/email` y la recuperación con el flag apagado) |
| 409 | — | Duplicado Mongoose |
| 409 | `EMAIL_ALREADY_EXISTS` | Email ya registrado |
| 409 | `CEDULA_ALREADY_EXISTS` | Cédula ya registrada |
| 409 | `EMAIL_NOT_CONFIGURED` | Se pide un flujo con correo y la costura está apagada |
| 429 | `RATE_LIMITED` | Rate limit |
| 500 | `SESSION_REVOKE_FAILED` | Fallo interno al revocar sesiones |
| 500 | `INVITATION_SEND_FAILED` | El transporte no confirmó el envío de la invitación (alta revertida) |
| 500 | `AUTH_INTERNAL_ERROR` | Fallo interno de Better Auth mapeado |
| 500 | — | Error no controlado |

---

## 10. Estructura de carpetas del backend

```text
backend/src/
├── container.js
├── server.js
├── infrastructure/{database,redis}/
├── modules/{auth,users,dashboard,auditoria,profile}/
├── routes/{index.js,v1/index.js}
└── shared/{dtos,email,errors,middleware,security}/
```

- `modules/*/` contiene controller, service, repository/model, routes y validation cuando aplica.
- `modules/auth/better-auth.js` es la configuración única de Better Auth; `modules/users/user.provision.service.js` es el único punto de creación de usuarios.
- `shared/dtos/` define los contratos de salida.
- `shared/email/` es la costura de correo (transporte nulo); `shared/security/` la política de contraseñas.
- `shared/middleware/` contiene auth, audit, errorHandler, security y validate.

---

## 11. Documentos relacionados

- [`AGENTS.md`](./AGENTS.md) — reglas obligatorias y punto de entrada.
- [`README.md`](./README.md) — instalación y descripción del proyecto.
- Memoria del proyecto (Engram) — arquitectura, decisiones, trampas, riesgos R-01..R-22 e historial.

> Los identificadores `R-xx` de esta guía son etiquetas históricas: su definición y estado vigente están en la memoria del proyecto, no en archivos del repositorio.
