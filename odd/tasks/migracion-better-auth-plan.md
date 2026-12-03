# Plan de implementación definitivo — Migración a Better Auth

> **Estado:** decisiones cerradas; pendiente de ejecución.
> **Fecha:** 2026-11-19.
> **Ubicación:** `documentacion/local/` (ignorada por git; no versionar).
> **Reemplaza a:** `plan-migracion-better-auth-v2.md` (2026-11-13) y `plan-migracion-better-auth.md` (2026-11-11), retirados del repositorio al absorber la gobernanza en memoria del proyecto; **no** deben usarse como fuente.
> **Alcance:** solo autenticación. No se rediseñan usuarios, dashboard ni auditoría; solo se tocan las partes estrictamente necesarias.
> **Este documento es autocontenido:** un agente con contexto cero debe poder ejecutarlo sin leer la conversación que lo originó.

---

## 0. Reglas de ejecución

Obligatorias para cada sprint. Provienen de `AGENTS.md` y no son negociables.

1. **Cero secretos.** Prohibido leer, imprimir, copiar o documentar valores de `.env`, `backend/request.http` o credenciales reales. Solo nombres de variables y placeholders en `.env.example`.
2. **No desactivar seguridad** (`helmet`, CORS con credenciales, `express-mongo-sanitize`, rate limiting, Zod, `authenticate`, `authorize`) para "probar".
3. **Cambio mínimo.** Un sprint toca solo los archivos de su allowlist. Si el impacto se amplía, detenerse y consultar.
4. **Preservar contratos y arquitectura.** Mantener `Route → authenticate/authorize → validate → Controller → Service → Repository → Model → DTO`. Sin capas nuevas ni dependencias no aprobadas.
5. **Verificación antes de cerrar.** Backend: `node --check` sobre cada archivo tocado. Frontend: `pnpm build`. Tests del sprint en verde.
6. **Idioma y estilo.** UI, mensajes, documentación y commits en español. Conservar comillas, punto y coma, indentación y JSDoc del archivo; no reformatear archivos completos.
7. **Sin commit automático.** Cada sprint termina con propuesta de commit; no se ejecuta sin instrucción explícita. Sin `Co-Authored-By` ni atribución de IA.
8. **No push** sin instrucción explícita.
9. **Documentación sincronizada** al cerrar cada sprint que cambie contrato o flujo: `backend_api_guide.md` para el contrato HTTP y la memoria del proyecto (Engram) para arquitectura, decisiones, trampas y estado. `README.md` si cambia el flujo de instalación o la descripción.
10. **Riesgos con ID.** Todo riesgo nuevo se registra en la memoria del proyecto (Engram) con ID antes de cerrar el sprint; el registro vigente R-01..R-22 se consulta ahí.

---

## 1. Punto de partida verificado

Estado real del repositorio al redactar este plan, verificado leyendo el código (no la documentación):

| Área | Hallazgo |
|---|---|
| Git | Base limpia en el commit `2392f83` (`fix(seguridad): remediar validacion, errores, sesion y proxy local`). `main` 2 commits por delante de `origin/main`, sin push. |
| Backend | Node.js ESM, Express 4, Mongoose 8, Zod 3, JWT, bcrypt, ioredis. Sin TypeScript. |
| Frontend | React 18, Vite 6, Zustand 5 con `persist`, TanStack Query 5, axios. |
| Login | `auth.service.js` acepta email o cédula, usa bcrypt con hash dummy para igualar tiempos y comprueba `estado` **antes** de validar la contraseña (R-22 vigente). |
| Sesión | Access JWT 15 min + refresh JWT 8 h; `req.user = { id, role, pwdChange }`; cookies `httpOnly`; `sameSite:'none'` en producción o `RENDER`. |
| Blacklist | SHA-256 en Redis (TTL calculado) y MongoDB (`TokenBlacklist`, TTL fijo 28 800 s → R-15). |
| Contrato | `POST /auth/refresh` existe y el interceptor de axios lo llama. |
| Repositorio de usuarios | `user.repository.js` valida `ObjectId` en `findById`/`findByIdAndUpdate` → bloquea IDs string. |
| Modelo de usuario | `password` es `required` y hay `pre('save')` con bcrypt 12 → debe salir del modelo, no basta con ignorarlo. |
| Auditoría | `usuario_id` es `ObjectId` con `ref:'User'` → bloquea IDs string y el `populate`. `sanitizeBody` **no** enmascara email ni cédula (R-10). |
| Rutas | `routes/index.js` monta v1 dos veces: `/api/v1` y `/api`. |
| Vercel | `frontend/vercel.json` solo tiene fallback SPA: en producción `/api` no está proxificado. |
| Rate limit | `apiLimiter` (200/15 min) cubre todo `/api`, incluidos los endpoints de auth. |
| Tests | No existe script `test`, ni CI, ni `MONGO_URI_TEST`. |

**Bloqueadores conocidos:** IDs string (repositorio y auditoría), `password` en el modelo, doble montaje de rutas y ausencia de proxy same-origin.

---

## 2. Decisiones congeladas

### 2.1 Datos y migración

| # | Decisión | Valor |
|---|---|---|
| 1 | Datos existentes | Solo datos de prueba; nada que preservar |
| 2 | Hashes bcrypt | No se migran; solo usuarios nuevos |
| 3 | Borrado | Autorizado en auth **y** auditoría |
| 4 | Cutover | Big bang con re-login |
| 5 | Git previo | Commit de la remediación ya ejecutado (`2392f83`); migración en rama nueva |

### 2.2 Esquema e identidad

| # | Decisión | Valor |
|---|---|---|
| 6 | Esquema / IDs | Canónico `user`/`session`/`account`/`verification`, `_id` string |
| 7 | Mongoose | Modelo `User` **solo lectura** sobre `user`, `_id` String, `strict:false`; escrituras vía `auth.api` |
| 8 | `name` | Se conservan `nombre` y `apellido`; `name` = `nombre apellido`, calculado en el único punto de creación |
| 9 | Identidad editable | Solo admin; se quita `email` de `PUT /api/profile` y del formulario de Perfil |
| 10 | Login | Email y cédula |
| 11 | Endpoints | Wrappers HTTP + `auth.api` interno; **no** se monta el handler nativo |
| 12 | `/auth/refresh` | Se elimina |
| 13 | Errores | Envelope en wrappers y `errorHandler`; tabla de mapeo de códigos |
| 14 | Cliente | Axios contra wrappers, `withCredentials: true` |
| 15 | Consumidores | Solo web React |

### 2.3 Sesión y seguridad

| # | Decisión | Valor |
|---|---|---|
| 16 | Modelo | Cookie de Better Auth, sin JWT |
| 17 | Duración | 8 h fijas; `updateAge = expiresIn` (sin renovación) |
| 18 | Cookie | Persistente con `Max-Age` |
| 19 | Sesiones | Una sola activa; un login nuevo revoca la anterior |
| 20 | Revocación | Contraseña, baja y cambio de rol |
| **21** | **Chequeo por request** | **Sin caché. Lectura del usuario por `_id` en cada request.** Ver §4 |
| 22 | CSRF | Validación de `Origin` de Better Auth + `SameSite=Lax` |
| 23 | Despliegue | Proxy same-origin en Vercel |
| 24 | Rate limit | Se conservan los limitadores de Express; se desactiva el de Better Auth |
| 25 | Contraseñas | 8+, mayúscula, minúscula, número |
| 26 | `localStorage` | Se elimina el token; sesión por cookie + `/auth/me` |

### 2.4 Usuarios, email, auditoría y operación

| # | Decisión | Valor |
|---|---|---|
| 27 | Roles | `role` custom + CRUD actual |
| 28 | Registro público | Deshabilitado |
| 29 | Alta | El admin elige por usuario: contraseña o invitación (con email habilitado) |
| 30 | Reset admin | Contraseña temporal (por defecto) o enlace de un solo uso (con email) |
| 31 | `debeCambiarPassword` | Server-side |
| 32 | Email | Sin proveedor en esta migración; costura preparada (`AUTH_EMAIL_ENABLED=false`) |
| 33 | Verificación de email | No bloquea; solo marca. Sin email, `emailVerified:true` al crear |
| 34 | Olvidé mi contraseña | Autoservicio + reset admin, activo solo con email habilitado |
| 35 | Reenvío de verificación | No aplica (verificación no bloqueante) |
| 36 | Cambio de email | Solo admin, sin verificación |
| 37 | Admin plugin | Sí, solo server-side, sin exponer rutas |
| 38 | Admin del seed | Debe cambiar contraseña |
| 39 | Auditoría | Esquema y acciones preservados |
| 40 | `usuario_id` | String + populate |
| 41 | Acciones nuevas | `PASSWORD_CHANGE`, `SESSION_REVOKE` |
| 42 | PII | Enmascarar email y cédula |
| 43 | Redis | Opcional; se mantiene **solo** para rate limiting y health |
| 44 | Tests backend | `node:test` + `supertest` + MongoDB de test |
| 45 | Tests frontend | Solo smoke manual |
| 46 | Vercel | Añadir rewrite `/api` → Render |
| 47 | Base de tests | `MONGO_URI_TEST` |

### 2.5 Modo dual (costura de email)

| # | Decisión | Valor |
|---|---|---|
| 49 | Coexistencia | Dos caminos simultáneos; el admin elige por usuario en el alta |
| 50 | Verificación con proveedor | No bloquea el login; el invitado queda verificado al usar el enlace |
| 51 | Recuperación con proveedor | Autoservicio con rate limit + reset por admin |
| 52 | Alcance preparatorio | Costura implementada sin transporte: `modoAlta`, `emailService` nulo y flag de configuración |

---

## 3. Contrato congelado

Cualquier desviación requiere autorización explícita y actualización de `backend_api_guide.md` en el mismo sprint.

### 3.1 Envelope y errores

Éxito:

```json
{ "success": true, "message": "opcional", "data": {} }
```

Listas paginadas añaden `pagination`. Error:

```json
{ "success": false, "message": "texto en español", "code": "CODIGO_OPCIONAL", "errors": [] }
```

`errors` solo en validaciones. Códigos nuevos obligatorios: `EMAIL_NOT_CONFIGURED`, `PASSWORD_CHANGE_REQUIRED` (ya existe), `INVALID_USER_ID`, `USER_NOT_FOUND`, `SESSION_REVOKE_FAILED`.

### 3.2 Endpoints

| Método | Ruta | Acceso | Contrato |
|---|---|---|---|
| POST | `/api/auth/login` | Público + `authLimiter` | Body `{ identifier, password }`. 200 con `{ user, sessionExpiry }` y `Set-Cookie`. Sin `accessToken` |
| POST | `/api/auth/logout` | Autenticado | 200. Revoca la sesión y limpia cookie |
| GET | `/api/auth/me` | Autenticado | 200 con `SessionUserDTO` |
| GET | `/api/auth/capabilities` | Público | 200 con `{ emailEnabled, recoveryEnabled }` |
| POST | `/api/auth/forgot-password` | Público + `authLimiter` | 200 genérico. **404** si el flag está apagado |
| POST | `/api/auth/reset-password` | Público + `authLimiter` | 200/400. **404** si el flag está apagado |
| POST | `/api/auth/refresh` | — | **404** |
| POST | `/api/auth/sign-up/email` | — | **404** |
| GET | `/api/users` | `admin` | Sin cambios; query Zod (`page`, `limit` 1–100, enums) |
| GET | `/api/users/:id` | `admin` | ID malformado → 400 `INVALID_USER_ID`; inexistente → 404 |
| POST | `/api/users` | `admin` | Body con `modoAlta: 'password' \| 'invitacion'` (default `password`) |
| PUT | `/api/users/:id` | `admin` | Sin `cedula`; sin `password` |
| DELETE | `/api/users/:id` | `admin` | Soft delete |
| POST | `/api/users/:id/reset-password` | `admin` | Body `{ modo: 'temporal' \| 'enlace' }` |
| POST | `/api/users/:id/revoke-sessions` | `admin` | 200; audita `SESSION_REVOKE` |
| PUT | `/api/profile` | Autenticado | **Sin `email`** |
| PUT | `/api/profile/password` | Autenticado + `passwordChangeLimiter` | Sin cambios de forma; internamente Better Auth |

Todas las rutas existen también bajo `/api/v1/...`, salvo `health`.

### 3.3 DTOs

`SessionUserDTO`: `{ id, nombre, apellido, email, role, fotoPerfil, debeCambiarPassword }`.

`UserDTO`: `{ id, nombre, apellido, cedula, fechaNacimiento, email, role, estado, telefono, direccion, fotoPerfil, createdAt, updatedAt }`.

`id` es String siempre. Nunca `_id` hacia el cliente.

### 3.4 Auditoría

Acciones: `CREAR`, `ACTUALIZAR`, `ELIMINAR`, `LOGIN`, `LOGOUT`, `ACCESO_DENEGADO`, `PASSWORD_CHANGE`, `SESSION_REVOKE`.

`usuario_id`: String con `ref:'User'`. `detalles.origin` para `PASSWORD_CHANGE`: `'self' | 'admin-reset'`.

Email y cédula se enmascaran en el body auditado. Contraseñas y tokens nunca se auditan.

---

## 4. Revocación inmediata y caché (decisión revisada)

La decisión anterior (cache de 30–60 s con invalidación en escritura) **queda derogada**. Se reemplaza por la única forma de garantizar revocación inmediata sin un modo de fallo dependiente de Redis.

**Regla:** la compuerta de autorización **no se cachea**.

- `authenticate` obtiene la sesión de Better Auth y lee el usuario por `_id` en MongoDB, con proyección de `estado`, `role`, `debeCambiarPassword` y los campos del DTO.
- No existe clave `user:session:*`. No existe `invalidateUserSessionCache`.
- Se elimina `CACHE_USER_SESSION_TTL` del entorno y `CacheService` del contenedor.
- Redis se mantiene **solo** para el store de rate limiting y para `GET /api/health`.
- Consecuencia: una lectura indexada extra por request. Aceptable para MVP; se mide en S6.
- Beneficio: la revocación es inmediata por construcción, sin ventana y sin depender de que una operación de caché salga bien.
- El riesgo R-25 (ventana de caché) **desaparece** del registro; en su lugar se documenta el costo de la lectura por request como nota de rendimiento.

Si en el futuro se necesita cachear, la única forma admisible es invalidación síncrona antes de responder 2xx y fallo cerrado si la invalidación falla. No se implementa ahora.

---

## 5. Infraestructura de tests

- `backend/package.json`: script `"test": "node --test --test-concurrency=1 tests/**/*.test.js"` y devDependency `supertest`.
- `backend/tests/helpers/db.js` con guardia obligatoria:
  - aborta si `MONGO_URI_TEST` no está definida;
  - aborta si es igual a `MONGO_URI`;
  - aborta si el nombre de la base no termina en `_test`;
  - limpia colecciones entre tests;
  - cierra conexión en `after`.
- Nunca se ejecutan tests contra la base real.
- Los tests arrancan la app sin `listen` (exportar `app` desde `server.js` o crear `app.js` separado).
- Cobertura mínima por sprint en §7.

---

## 6. Sprints

Regla de despliegue: **S1–S3 no se despliegan**. Rompen compatibilidad con el cliente actual; su validación es automatizada. El primer despliegue posible es al cerrar S6.

---

### Sprint 0 — Preparación y spike (bloqueante)

**Objetivo:** eliminar la incertidumbre técnica antes de comprometer código de producto.

**Backend**
- [ ] Crear rama `feat/better-auth` desde `2392f83`.
- [ ] Fijar versión exacta de `better-auth` en un spike aislado; no tocar `package.json` de la rama principal hasta el *go*.
- [ ] Validar montaje con `auth.api` y reenvío manual de `Set-Cookie` a Express (`asResponse:true`).
- [ ] Validar adapter MongoDB con `_id` String conviviendo con Mongoose `_id:String, strict:false`.
- [ ] Validar `additionalFields` para todos los campos de dominio.
- [ ] Validar índice único de `cedula` fuera de Better Auth.
- [ ] Validar admin plugin (`createUser`, `setUserPassword`, revocación) sin exponer rutas.
- [ ] Validar `disableSignUp` y ausencia de handler nativo.
- [ ] Validar sesión única con hook `session.create.before`.
- [ ] Validar `expiresIn`/`updateAge` = 8 h y atributos de cookie.
- [ ] Validar `populate` de auditoría con `_id` String.
- [ ] Validar que `express-mongo-sanitize` y `helmet` no alteran los wrappers.
- [ ] Validar propagación de `Origin` e IP real detrás de `trust proxy`.
- [ ] Preparar infraestructura de tests (§5) y confirmar `MONGO_URI_TEST`.

**Frontend**
- [ ] Prototipo de `frontend/vercel.json` con `/api/:path*` → Render antes del fallback SPA, desplegado en preview.
- [ ] Verificar `Set-Cookie` a través del rewrite: `HttpOnly`, `Secure`, `SameSite=Lax`, `Max-Age`, path y dominio.

**Pruebas de salida**
- Cookie persistente y reutilizable en Chrome, Safari y Firefox, incluido preview.
- Mongoose lee documentos escritos por Better Auth y viceversa sin perder campos.
- `POST /api/auth/sign-up/email` → 404.
- Segundo login invalida la primera sesión en el spike.

**Salida:** `documentacion/local/spike-better-auth.md` con hallazgos y decisión *go/no-go*. Sin *go* no se ejecuta S1.

---

### Sprint 1 — Backend: núcleo de sesión

**Objetivo:** autenticación por cookie funcional y contrato estable.

**Backend**
- [ ] Fijar `better-auth`; retirar `jsonwebtoken` y `bcrypt`.
- [ ] Crear `backend/src/modules/auth/better-auth.js`: `baseURL`, `secret`, `trustedOrigins`, adapter, `additionalFields`, `session.expiresIn/updateAge`, `disableSignUp`, `rateLimit.enabled=false`.
- [ ] Eliminar `infrastructure/jwt/jwt.utils.js`, `modules/auth/auth.model.js`, `modules/auth/auth.repository.js` y `TokenBlacklist` del contenedor.
- [ ] `auth.service.js`: resolver cédula→email y delegar en `auth.api.signInEmail`; eliminar bcrypt y hash dummy.
- [ ] `auth.controller.js`: copiar `Set-Cookie`; quitar `accessToken`; devolver `user` y `sessionExpiry`.
- [ ] `auth.routes.js`: `login`, `logout`, `me`; eliminar `refresh`.
- [ ] `auth.middleware.js`: sesión → usuario por `_id`; aplicar `estado`, `role`, `debeCambiarPassword`; mantener whitelist `me`/`logout`/`profile-password` y normalización `/api/v1`.
- [ ] `errorHandler.js`: tabla de mapeo de códigos de Better Auth al envelope.
- [ ] Eliminar `CacheService` del contenedor y `CACHE_USER_SESSION_TTL` del entorno.

**Frontend**
- Sin cambios.

**Pruebas (supertest)**
- Login con email y con cédula (incluye normalización y minúsculas).
- Credenciales inválidas: 401 genérico, sin distinguir usuario inexistente.
- Cuenta inactiva: 403 sin filtrar más que un error genérico.
- Cookie: `HttpOnly`, `Secure`, `SameSite=Lax`, `Max-Age=28800`.
- `POST /api/auth/refresh` → 404; `sign-up/email` → 404.
- `GET /auth/me` con y sin cookie.
- Logout revoca y limpia cookie.
- `debeCambiarPassword:true` bloquea todo salvo `me`, `logout`, `PUT /profile/password`.
- Mutación con `Origin` inválido → rechazada.
- Errores mapeados al envelope.

**Salida:** suite verde, `node --check` limpio, sin referencias a JWT en el módulo auth.

---

### Sprint 2 — Backend: usuarios, provisión dual y revocación

**Objetivo:** CRUD adaptado, un único punto de creación y revocación inmediata.

**Backend**
- [ ] `user.model.js`: quitar `password`, hook bcrypt y `comparePassword`; `_id:String`, `strict:false`, `name`.
- [ ] `user.repository.js`: quitar validación `ObjectId`; validar *shape* del ID (32 alfanuméricos) para conservar 400.
- [ ] `provisionUser({ datos, modoAlta, actorId })` como único punto de creación; lo usan el alta y el seed.
- [ ] `modoAlta:'password'`: contraseña, `emailVerified:true`, `debeCambiarPassword:true`.
- [ ] `modoAlta:'invitacion'`: sin contraseña, `emailVerified:false`, `debeCambiarPassword:false`, `emailService.sendInvitation`.
- [ ] `user.validation.js`: `modoAlta` enum, `superRefine` de contraseña según modo; misma regla en el servicio.
- [ ] `email.service.js` + `NullEmailTransport`; `AUTH_EMAIL_ENABLED` resuelto en `container.js`.
- [ ] `GET /api/auth/capabilities` público sin PII.
- [ ] `POST /api/users/:id/reset-password` con `modo: 'temporal' | 'enlace'`.
- [ ] `POST /api/users/:id/revoke-sessions` con auditoría `SESSION_REVOKE`.
- [ ] Rutas `forgot-password` y `reset-password` montadas solo con el flag activo; si no, 404.
- [ ] Reset temporal: contraseña aleatoria fuerte, `debeCambiarPassword:true`, revocación global, devuelta una sola vez.
- [ ] Sesión única vía `session.create.before`.
- [ ] Revocación global al cambiar contraseña, `estado` o `role`, en la misma operación.
- [ ] Sin caché de compuerta (§4): una lectura por request.

**Frontend**
- Sin cambios.

**Pruebas (supertest)**
- Alta `password` → 201 con `debeCambiarPassword:true`.
- Alta `invitacion` con flag apagado → 409 `EMAIL_NOT_CONFIGURED` y **ningún documento creado**.
- `invitacion` con `password` en el body → 400.
- Contraseña débil en alta y en reset → 400.
- `cedula`/`email` duplicados → 409 mapeado.
- ID malformado → 400; ID inexistente → 404.
- Reset temporal: devuelve la contraseña una sola vez, revoca sesiones y marca cambio obligatorio.
- Reset `enlace` con flag apagado → 409.
- Dos logins seguidos: la primera sesión queda inválida.
- Cambio de `role` o `estado`: sesiones revocadas en la misma operación.
- Revocación inmediata: tras desactivar, la siguiente petición del usuario falla sin esperar TTL alguno.
- `capabilities` con flag apagado → `{ emailEnabled:false, recoveryEnabled:false }`.
- `forgot-password` con flag apagado → 404.

**Salida:** suite verde y evidencia de que ninguna ruta deja una cuenta sin credencial utilizable.

---

### Sprint 3 — Backend: auditoría, seed y datos

**Objetivo:** trazabilidad completa y datos de arranque coherentes.

**Backend**
- [ ] `auditoria.model.js`: `usuario_id` String con `ref:'User'`; añadir `PASSWORD_CHANGE` y `SESSION_REVOKE`.
- [ ] `audit.middleware.js`: quitar exclusión de `refresh`; enmascarar `email` y `cedula`; mapear cambio de contraseña, reset, revocación y revocación por nuevo login.
- [ ] `toAuditoriaDTO` y filtros admin con `populate` sobre `_id` String.
- [ ] `seed.js`: usar `provisionUser`; `emailVerified:true`, `debeCambiarPassword:true`; quitar `cargo`.
- [ ] Script de limpieza con la misma guardia que los tests: `users`, `sessions`, `accounts`, `verifications`, `tokenblacklists`, `auditorias`.

**Frontend**
- Sin cambios.

**Pruebas (supertest)**
- Login y logout con `usuario_id` String.
- Cambio de contraseña → `PASSWORD_CHANGE` con `origin:'self'`.
- Reset de admin → `PASSWORD_CHANGE` con `origin:'admin-reset'`, sin contraseña en `detalles`.
- Nuevo login que invalida → `SESSION_REVOKE`.
- Body con email/cédula enmascarados; contraseñas nunca presentes.
- `populate` en consulta admin devuelve usuario sin `_id`.
- Fallo de escritura de auditoría no rompe la operación principal.
- Limpieza contra URI no `_test` aborta.
- Seed crea admin con cambio obligatorio.

**Salida:** trazabilidad completa y datos de prueba listos para el cutover.

---

### Sprint 4 — Frontend: sesión sin token

**Objetivo:** sesión gestionada por cookie, sin credenciales accesibles desde JavaScript.

**Backend**
- Solo soporte puntual derivado de las pruebas de humo.

**Frontend**
- [ ] `authStore.js`: sin `persist`, sin `accessToken`; estado de arranque explícito.
- [ ] `App.jsx`: `/auth/me` al montar sin depender de `isAuthenticated`; retirar countdown local.
- [ ] `api.js`: quitar inyección `Bearer`, cola de refresh y mensaje `TOKEN_REFRESHED`.
- [ ] Conservar `BroadcastChannel` **solo** para `LOGOUT` (evita dejar otra pestaña activa; no transporta tokens).
- [ ] `authService.js`: eliminar `refresh`.
- [ ] Limpiar `auth-storage` legado al arrancar.
- [ ] `LoginPage`: mensajes según códigos mapeados.

**Pruebas**
- `pnpm build` correcto.
- Login → recarga → sesión restaurada por cookie.
- `localStorage` sin token ni `auth-storage`.
- 401 → estado limpio y `/login`.
- 403 `PASSWORD_CHANGE_REQUIRED` → `/cambiar-password`.
- Logout en una pestaña expulsa la otra.
- Sin intentos de refresh ni bucles al expirar.

**Salida:** sesión completa en cliente sin tokens expuestos. Cierra R-01 en la práctica.

---

### Sprint 5 — Frontend: usuarios, perfil y capacidades

**Objetivo:** UI coherente con lo que el servidor realmente permite.

**Backend**
- Solo soporte puntual.

**Frontend**
- [ ] `ProfilePage`: quitar `email`; ajustar `validations/profile.js`.
- [ ] `UserFormPage`: selector `modoAlta` solo si `capabilities.emailEnabled`.
- [ ] `UsersPage`: reset temporal/enlace y "Revocar sesiones" con confirmación.
- [ ] `authService`: `capabilities`, `forgotPassword`, `resetPassword`.
- [ ] `LoginPage`: enlace de recuperación solo si `recoveryEnabled`.
- [ ] Rutas `/recuperar` y `/restablecer` condicionadas; si no, `NotFound`.
- [ ] Auditoría: etiquetas y filtros de las acciones nuevas.

**Pruebas**
- `pnpm build` correcto.
- Con flag apagado: sin selector de invitación, sin recuperación, sin transporte en el bundle.
- Alta con contraseña funciona como hoy.
- Reset temporal se muestra una vez y se descarta al cerrar.
- Perfil no permite editar email; el backend lo rechaza si se fuerza.
- Filtros de auditoría muestran `PASSWORD_CHANGE` y `SESSION_REVOKE`.

**Salida:** UI alineada con `capabilities`.

---

### Sprint 6 — Integración, despliegue y cierre

**Objetivo:** migración en producción con evidencia.

**Backend**
- [ ] `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `FRONTEND_URL`, `AUTH_EMAIL_ENABLED=false`, `trust proxy`.
- [ ] Retirar `JWT_*` y `CACHE_USER_SESSION_TTL` de `.env.example`.
- [ ] Añadir `BETTER_AUTH_*` y `AUTH_EMAIL_ENABLED` solo como nombres/placeholders.

**Frontend**
- [ ] `vercel.json`: rewrite `/api/:path*` antes del fallback.
- [ ] `VITE_API_URL` vacío en producción.

**Datos**
- [ ] Backup lógico previo.
- [ ] Limpieza autorizada y seed en la misma ventana de despliegue.

**Pruebas**
- [ ] Suite backend completa contra `MONGO_URI_TEST`.
- [ ] Smoke E2E en Chrome, Safari y Firefox a través del rewrite: login, recarga, cambio obligatorio, logout, expiración.
- [ ] Grep de cierre: sin `jsonwebtoken`, `bcrypt`, `TokenBlacklist`, `/auth/refresh`, `accessToken`, `CACHE_USER_SESSION_TTL`.
- [ ] Contraseña temporal ausente de logs y auditoría.

**Documentación**
- [ ] `backend_api_guide.md` (contrato HTTP completo de la migración).
- [ ] Memoria del proyecto (Engram): arquitectura, decisiones, trampas y estado posterior a la migración.
- [ ] Riesgos en memoria: cerrar R-01/02/03/08/15/22, atenuar R-10, abrir R-23/R-24/R-26…R-32, retirar R-25.
- [ ] `README.md`.

**Salida:** migración cerrada, documentación sincronizada y propuesta de commit final.

---

## 7. Matriz de pruebas consolidada

| Área | Caso | Sprint |
|---|---|---|
| Login | Email, cédula, normalización | S1 |
| Login | Credenciales inválidas, cuenta inactiva, no enumeración | S1 |
| Cookie | Atributos y `Max-Age` | S1, S0 |
| Sesión | `/me`, logout, expiración 8 h | S1, S6 |
| Contrato | `/refresh` y `sign-up/email` → 404 | S1 |
| Gate | `debeCambiarPassword` y whitelist | S1 |
| Seguridad | `Origin` inválido, rate limit | S1, S6 |
| Alta | `password`, `invitacion`, flag apagado | S2 |
| Alta | Contraseña débil, duplicados, IDs | S2 |
| Reset | Temporal (una vez), enlace, revocación | S2 |
| Sesiones | Única, revocación por rol/estado/contraseña | S2 |
| Revocación | Inmediata sin caché | S2 |
| Capabilities | Flag apagado y activo | S2, S5 |
| Auditoría | Acciones, PII, `usuario_id` String, populate | S3 |
| Auditoría | Fire-and-forget | S3 |
| Seed | Admin con cambio obligatorio | S3 |
| Frontend | Sesión restaurada, 401, 403, logout multi-pestaña | S4 |
| Frontend | `localStorage` limpio, build | S4 |
| Frontend | Modo dual, perfil sin email, filtros | S5 |
| E2E | Tres navegadores tras rewrite | S6 |
| Cierre | Grep de código muerto | S6 |

---

## 8. Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-23 | `Set-Cookie` no sobrevive al rewrite de Vercel | S0/S9 obligatorio antes de activar `Lax` |
| R-24 | Drift entre esquema de Better Auth y modelo Mongoose | `strict:false` + whitelist del DTO + spike |
| R-26 | Divergencia de versión de `better-auth` | Versión exacta |
| R-27 | `setUserPassword` puede saltarse la política | `validatePasswordPolicy` compartido antes de llamar |
| R-28 | La revocación por nuevo login no es nativa | Hook + prueba |
| R-29 | Sin email no hay recuperación autoservicio | Reset temporal + cambio obligatorio + auditoría |
| R-30 | Seed con contraseña conocida | Cambio obligatorio al primer login (R-04) |
| R-31 | Enlace de invitación como credencial temporal | Caducidad corta, un solo uso, revocación al usar |
| R-32 | `capabilities` desincronizado | Derivado del flag del servidor, nunca de una variable de build |

**Resueltos por esta migración:** R-01, R-02, R-03, R-08, R-15, R-22.
**Atenuado:** R-10.
**Retirado:** R-25 (la compuerta no se cachea).
**Fuera de alcance:** R-06, R-09, R-11, R-12.

**Riesgo residual aceptado (R-29):** el admin conoce una contraseña temporal hasta el primer login y podría suplantar al usuario. Se acota con `debeCambiarPassword`, revocación global y auditoría con actor. Solo desaparece con el camino de invitación.

---

## 9. Prerrequisitos

- [x] Permiso para borrar auth y auditoría.
- [x] Commit previo ejecutado (`2392f83`).
- [x] URL pública del backend en Render.
- [ ] `MONGO_URI_TEST` separada de la real.
- [ ] `BETTER_AUTH_SECRET` y `BETTER_AUTH_URL` generados.
- [ ] Rama `feat/better-auth` creada.

Sin `MONGO_URI_TEST` no se ejecutan S1–S3 y el plan se detiene en S0.

---

## 10. Rollback

1. `git revert` del trabajo de migración hasta `2392f83`.
2. Restaurar `users`, `sessions`, `accounts`, `verifications`, `tokenblacklists` y `auditorias` desde el backup.
3. Redesplegar la versión anterior del backend y del frontend.
4. Revertir el rewrite de Vercel si fue la causa.

No hay migración destructiva de datos reales: solo datos de prueba.

---

## 11. Definition of Done y commits

Un sprint se considera cerrado cuando:

- [ ] Todas sus tareas están marcadas y verificadas.
- [ ] Los tests del sprint pasan contra `MONGO_URI_TEST` (S1–S3) o el smoke manual está registrado (S4–S6).
- [ ] `node --check` y/o `pnpm build` limpios.
- [ ] No hay secretos en el diff.
- [ ] La documentación afectada está actualizada.
- [ ] El riesgo nuevo tiene ID y evidencia.
- [ ] Se presentó la propuesta de commit, sin ejecutarla.

Formato de commit: `tipo(ámbito): resumen en español`, con cuerpo breve de qué y por qué. Sin atribución de IA.

---

## Anexo A. Mapa de archivos

**Backend**

- `backend/src/modules/auth/*` — nuevos `better-auth.js` y `email.service.js`; se eliminan `auth.model.js` y `auth.repository.js`.
- `backend/src/modules/users/*` — modelo, repositorio, servicio, validación, rutas y controlador.
- `backend/src/modules/profile/*` — quitar email del contrato y cambio de contraseña vía Better Auth.
- `backend/src/modules/auditoria/*` — `usuario_id` String, acciones nuevas, DTO.
- `backend/src/shared/middleware/auth.middleware.js` — sesión y gate.
- `backend/src/shared/middleware/audit.middleware.js` — eventos y PII.
- `backend/src/shared/middleware/errorHandler.js` — mapeo de códigos.
- `backend/src/shared/middleware/security.middleware.js` — rate limit propio.
- `backend/src/shared/dtos/user.dto.js` y `auditoria.dto.js`.
- `backend/src/routes/index.js`, `backend/src/routes/v1/index.js`.
- `backend/src/container.js`, `backend/src/server.js`.
- `backend/src/infrastructure/jwt/jwt.utils.js` — eliminar.
- `backend/src/infrastructure/redis/cache.service.js` — eliminar del contenedor.
- `backend/scripts/seed.js`, `backend/scripts/limpiar-datos.js`.
- `backend/tests/**`, `backend/package.json`, `backend/.env.example`.

**Frontend**

- `frontend/src/stores/authStore.js`.
- `frontend/src/services/api.js`, `authService.js`, `userService.js`.
- `frontend/src/pages/Login/*`, `pages/Profile/*`, `pages/Users/*`, `pages/Auditoria/*`.
- `frontend/src/components/layout/ProtectedRoute.jsx`.
- `frontend/src/App.jsx`, `frontend/src/validations/profile.js`.
- `frontend/vite.config.js`, `frontend/vercel.json`, `frontend/.env.example`.

**Documentación**

- `backend_api_guide.md`, `README.md` y `AGENTS.md` si cambian reglas o flujos.
- Memoria del proyecto (Engram): arquitectura, decisiones, trampas, riesgos e historial.

---

## Anexo B. Orden de lectura para un contexto nuevo

1. `AGENTS.md` — reglas transversales.
2. Este documento — decisiones, contrato y sprints.
3. `backend_api_guide.md` — contrato HTTP vigente antes de la migración.
4. `backend/src/modules/auth/*` y `backend/src/shared/middleware/auth.middleware.js` — implementación actual.
5. `backend/src/modules/users/user.model.js`, `user.repository.js`, `user.service.js` — bloqueadores de IDs String.
6. `backend/src/modules/auditoria/auditoria.model.js` y `audit.middleware.js` — auditoría.
7. `frontend/src/stores/authStore.js`, `frontend/src/services/api.js`, `frontend/src/App.jsx` — sesión actual.

No leer `.env` ni `backend/request.http`.
