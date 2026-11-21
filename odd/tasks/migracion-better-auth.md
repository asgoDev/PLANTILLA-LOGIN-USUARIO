# Migración a Better Auth (sesiones por cookie)

> Norma completa: `odd/tasks/migracion-better-auth-plan.md` (copia versionada del plan) y `documentacion/local/plan-implementacion-better-auth-definitivo.md` (original local) + `backend_api_guide.md`. Este documento fija el contrato observable y el plan de tareas; ante duda de detalle manda el plan, salvo lo que enmiende S12.
> Rama: `feat/better-auth` desde `1ba7a18` (base de gobernanza). El plan cita `2392f83` porque describe el estado previo a esa absorción; ver L6. Alcance: solo autenticación; no se rediseñan usuarios, dashboard ni auditoría.
> Estado: **T0 cerrado por evidencia** — 15/15 items del checklist en PASS, 70/70 aserciones en sandbox y 10/10 en Atlas (`plantilla_test`). Resta R-23 (cookie a través del rewrite de Vercel) como gate de preview. T1 listo para arrancar.

## Specs

> **Vigencia:** las enmiendas **S12** (spike T0) prevalecen sobre cualquier spec de este documento o decisión del plan que las contradiga. Evidencia completa: `odd/tasks/migracion-better-auth-spike.md` §4.

### S1 — Sesión por cookie, sin JWT

- «**Modelo:** Cookie de Better Auth, sin JWT» (plan §2.3 #16).
- «**Duración:** 8 h fijas; `updateAge = expiresIn` (sin renovación)» (§2.3 #17).
- «**Cookie:** Persistente con `Max-Age`» (§2.3 #18).
- «**Sesiones:** Una sola activa; un login nuevo revoca la anterior» (§2.3 #19).
- «**CSRF:** Validación de `Origin` de Better Auth + `SameSite=Lax`» (§2.3 #22).
- «**Rate limit:** Se conservan los limitadores de Express; se desactiva el de Better Auth» (§2.3 #24).
- «**`localStorage`:** Se elimina el token; sesión por cookie + `/auth/me`» (§2.3 #26).
- Login: «200 con `{ user, sessionExpiry }` y `Set-Cookie`. Sin `accessToken`» (§3.2).
- Prueba obligatoria de cookie: `HttpOnly`, `Secure`, `SameSite=Lax`, `Max-Age=28800` (§6 S1).

### S2 — Contrato de endpoints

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

«Todas las rutas existen también bajo `/api/v1/...`, salvo `health`» (§3.2). No se monta el handler nativo de Better Auth (§2.2 #11).

### S3 — Envelope, errores y DTOs

- Éxito: `{ "success": true, "message": "opcional", "data": {} }`; las listas paginadas añaden `pagination` (§3.1).
- Error: `{ "success": false, "message": "texto en español", "code": "CODIGO_OPCIONAL", "errors": [] }`; `errors` solo en validaciones (§3.1).
- «Códigos nuevos obligatorios: `EMAIL_NOT_CONFIGURED`, `PASSWORD_CHANGE_REQUIRED` (ya existe), `INVALID_USER_ID`, `USER_NOT_FOUND`, `SESSION_REVOKE_FAILED`» (§3.1).
- `SessionUserDTO`: `{ id, nombre, apellido, email, role, fotoPerfil, debeCambiarPassword }` (§3.3).
- `UserDTO`: `{ id, nombre, apellido, cedula, fechaNacimiento, email, role, estado, telefono, direccion, fotoPerfil, createdAt, updatedAt }` (§3.3).
- «`id` es String siempre. Nunca `_id` hacia el cliente» (§3.3).

### S4 — Compuerta y revocación inmediata

- «La decisión anterior (cache de 30–60 s con invalidación en escritura) **queda derogada**» (§4).
- «**Regla:** la compuerta de autorización **no se cachea**» (§4): lectura del usuario por `_id` en cada request, con proyección de `estado`, `role`, `debeCambiarPassword` y los campos del DTO.
- «No existe clave `user:session:*`. No existe `invalidateUserSessionCache`. Se elimina `CACHE_USER_SESSION_TTL` del entorno y `CacheService` del contenedor» (§4).
- «Redis se mantiene **solo** para el store de rate limiting y para `GET /api/health`» (§4).
- Revocación en la misma operación al cambiar contraseña, `estado` o `role`; dos logins seguidos invalidan la primera sesión (§6 S2).

### S5 — Usuarios: alta dual, reset y capacidades

- «**Roles:** `role` custom + CRUD actual»; «**Registro público:** Deshabilitado» (§2.4 #27, #28).
- «**Alta:** El admin elige por usuario: contraseña o invitación (con email habilitado)» (#29).
- «**Reset admin:** Contraseña temporal (por defecto) o enlace de un solo uso (con email)» (#30).
- «**`debeCambiarPassword`:** Server-side» (#31). «**Admin del seed:** Debe cambiar contraseña» (#38).
- «**Email:** Sin proveedor en esta migración; costura preparada (`AUTH_EMAIL_ENABLED=false`)» (#32).
- «**Verificación de email:** No bloquea; solo marca. Sin email, `emailVerified:true` al crear» (#33).
- «**Contraseñas:** 8+, mayúscula, minúscula, número» (§2.3 #25). La misma política se valida antes de llamar a `setUserPassword` (riesgo R-27).
- «`provisionUser({ datos, modoAlta, actorId })` como único punto de creación; lo usan el alta y el seed» (§6 S2).
- Alta `invitacion` con el flag apagado → «409 `EMAIL_NOT_CONFIGURED` y **ningún documento creado**» (§6 S2).
- `forgot-password` y `reset-password` se montan solo con el flag activo; si no, 404 (§6 S2).

### S6 — Auditoría

- Acciones: «`CREAR`, `ACTUALIZAR`, `ELIMINAR`, `LOGIN`, `LOGOUT`, `ACCESO_DENEGADO`, `PASSWORD_CHANGE`, `SESSION_REVOKE`» (§3.4).
- «`usuario_id`: String con `ref:'User'`. `detalles.origin` para `PASSWORD_CHANGE`: `'self' | 'admin-reset'`» (§3.4).
- «Email y cédula se enmascaran en el body auditado. Contraseñas y tokens nunca se auditan» (§3.4).
- «Fallo de escritura de auditoría no rompe la operación principal» (§6 S3). Reset temporal: la contraseña «ausente de logs y auditoría» (§6 S6).

### S7 — Frontend sin credenciales accesibles

- «`authStore.js`: sin `persist`, sin `accessToken`; estado de arranque explícito»; «`App.jsx`: `/auth/me` al montar sin depender de `isAuthenticated`; retirar countdown local» (§6 S4).
- «`api.js`: quitar inyección `Bearer`, cola de refresh y mensaje `TOKEN_REFRESHED`»; «`authService.js`: eliminar `refresh`»; «Limpiar `auth-storage` legado al arrancar» (§6 S4).
- «Conservar `BroadcastChannel` **solo** para `LOGOUT` (evita dejar otra pestaña activa; no transporta tokens)» (§6 S4).
- «`ProfilePage`: quitar `email`»; «`UserFormPage`: selector `modoAlta` solo si `capabilities.emailEnabled`»; «`LoginPage`: enlace de recuperación solo si `recoveryEnabled`» (§6 S5).
- «Rutas `/recuperar` y `/restablecer` condicionadas; si no, `NotFound`» (§6 S5).

### S8 — Infraestructura de tests

- `backend/package.json`: `"test": "node --test --test-concurrency=1 tests/**/*.test.js"` y devDependency `supertest` (§5).
- `backend/tests/helpers/db.js` con guardia obligatoria: «aborta si `MONGO_URI_TEST` no está definida; aborta si es igual a `MONGO_URI`; aborta si el nombre de la base no termina en `_test`; limpia colecciones entre tests; cierra conexión en `after`» (§5).
- «Nunca se ejecutan tests contra la base real»; la app se arranca sin `listen` (§5).
- Cobertura mínima por sprint: §7 del plan (matriz consolidada).

### S9 — Configuración y despliegue

- Backend: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `FRONTEND_URL`, `AUTH_EMAIL_ENABLED=false`, `trust proxy`; retirar `JWT_*` y `CACHE_USER_SESSION_TTL` de `.env.example` (§6 S6).
- Frontend: «`vercel.json`: rewrite `/api/:path*` antes del fallback»; «`VITE_API_URL` vacío en producción» (§6 S6).
- Regla de despliegue: «**S1–S3 no se despliegan**. Rompen compatibilidad con el cliente actual; su validación es automatizada. El primer despliegue posible es al cerrar S6» (§6).
- Nunca se documentan valores: solo nombres de variables (regla de ejecución 1, §0).

### S10 — Riesgos de la migración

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

«**Resueltos por esta migración:** R-01, R-02, R-03, R-08, R-15, R-22. **Atenuado:** R-10. **Retirado:** R-25 (la compuerta no se cachea). **Fuera de alcance:** R-06, R-09, R-11, R-12» (§8).

### S11 — Reglas de ejecución

Provienen de `AGENTS.md` y del §0 del plan: cero secretos; no desactivar `helmet`, CORS con credenciales, `express-mongo-sanitize`, rate limiting, Zod, `authenticate` ni `authorize`; cambio mínimo por allowlist de sprint; preservar `Route → authenticate/authorize → validate → Controller → Service → Repository → Model → DTO`; `node --check` y `pnpm build` antes de cerrar; español en UI, mensajes, documentación y commits; **sin commit automático** ni `Co-Authored-By`; **sin push** sin instrucción explícita; el cierre de sprint propone commit, no lo ejecuta.

### S12 — Enmiendas del spike T0 (prevalecen sobre el plan)

Evidencia: `odd/tasks/migracion-better-auth-spike.md` §4; `better-auth@1.7.27`; 70/70 aserciones en el sandbox y 10/10 en Atlas (`plantilla_test`).

| ID | Requisito obligatorio |
|---|---|
| H-01 | `advanced.database.generateId` debe ser una **función** que devuelva 32 caracteres alfanuméricos. Sin ella (o con `'uuid'`) el `_id` se persiste como `ObjectId` y el requisito de ID String falla. Sustituye el §2.2 #6/#7 del plan. |
| H-02 | El wrapper valida el origen: `auth.api` **no** valida `Origin` (ese middleware vive en el handler nativo, que no se monta). Sin la validación en el wrapper hay CSRF. |
| H-03 | `advanced.ipAddress.ipAddressHeaders = ['x-real-ip']` y `trust proxy` con los hops exactos: `session.ipAddress` toma el `X-Forwarded-For` crudo, que es falsificable. |
| H-04 | `mongoSanitize()` debe ejecutarse **después** de `express.json()` en `backend/src/server.js` (hoy corre en `:33` y el body se parsea en `:43`): el body nunca se sanitizaba. Riesgo nuevo R-34. |
| H-05 | El wrapper de login descarta `token` de la respuesta de `auth.api.signInEmail`: reenvía solo `Set-Cookie` y `{ user, sessionExpiry }`. |
| H-06 | Toda llamada de administración (`setUserPassword`, `setRole`, `revokeUserSessions`) debe reenviar `headers` con la sesión del admin. `createUser` no exige sesión: la protección efectiva es la ruta. |
| H-07 | `validatePasswordPolicy` corre **antes** de `setUserPassword`: la librería acepta `aaaaaaaa` (R-27 confirmado). |

Consecuencias de diseño verificadas:

- Con `disableSignUp: true`, `signUpEmail` responde `400 EMAIL_PASSWORD_SIGN_UP_DISABLED`, pero `createUser` del plugin admin **sí** funciona: `provisionUser` usa `createUser`, nunca `signUpEmail`.
- En producción el nombre de cookie es `__Secure-better-auth.session_token` (con `Secure`); en desarrollo `better-auth.session_token`. Cualquier lectura o limpieza de cookie en el frontend debe contemplar ambos.
- `session.expiresAt - createdAt = 28800 s` sin renovación deslizante: dos `getSession` seguidos no la extienden.
- Riesgos nuevos: **R-33** (rate limit con IP compartida detrás de proxies; probar `X-Forwarded-For` y hops en T1) y **R-34** (orden de `mongoSanitize` en el código actual, P2).

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
|---|---|---|---|---|
| T0 | Spike bloqueante: montaje con `auth.api`, adapter `_id` String, `additionalFields`, admin plugin, sesión única, cookies a través del proxy de Vercel; salida `documentacion/local/spike-better-auth.md` con go/no-go | S1, S8, S9, S10 | inline (requiere DB y despliegue de preview) | pendiente |
| T1 | Backend: núcleo de sesión (better-auth.js, eliminar JWT/bcrypt/TokenBlacklist/CacheService, middleware de compuerta, errorHandler) + suite | S1, S2, S3, S4, S8, S11 | worker secuencial + verify | pendiente |
| T2 | Backend: usuarios (modelo y repositorio con ID String), `provisionUser` dual, reset, revoke-sessions, capabilities + suite | S2, S3, S5, S8, S11 | worker secuencial + verify | pendiente |
| T3 | Backend: auditoría (usuario_id String, acciones nuevas, PII enmascarada), seed y script de limpieza + suite | S6, S8, S11 | worker secuencial + verify | pendiente |
| T4 | Frontend: sesión sin token (`authStore`, `App.jsx`, `api.js`, `authService`, limpieza de `auth-storage`, `BroadcastChannel` solo LOGOUT) + build | S1, S7, S11 | worker secuencial + verify | pendiente |
| T5 | Frontend: perfil sin email, `modoAlta` por capabilities, reset/revocar en usuarios, rutas de recuperación condicionadas, filtros de auditoría + build | S5, S7, S11 | worker secuencial + verify | pendiente |
| T6 | Integración y cierre: entorno, rewrite de Vercel, backup y limpieza, suite completa, smoke en tres navegadores, grep de cierre y sincronización documental | S8, S9, S10, S11 | inline + verify independiente | pendiente |

Reglas de secuencia: T1 → T2 → T3 son dependientes (no paralelizar). S1–S3 no se despliegan. T6 es el primer despliegue posible.

## Log

**L1 (solicitud original, verbatim):**

> Este es una plantilla MERN. Quisiera implementar un plan plan-implementacion-better-auth-definitivo.md que esta en la carpeta documentacion/local, pero antes quisiera preparar el proyecto. Hay varios archivos como MEMORY, AGENTS, PROJECT_CONTEXT y todo el contenido ubicado en la carpeta documentacion que prepare antes de empezar a utilizar un harness, lo cual ahora es diferente. podrias absorver toda esa informacion en el sistema sobre el que esta diseñado este harness (gentle-ai) y luego borrar esos archivos de memoria y contexto que ya no serian necesarios dentro de aqui. Avisame cuando todo este preparado y te indico para luego implementar el plan contenido en plan-implementacion-better-auth-definitivo.md, los otros archivos dentro de documentacion/local no son tan importantes porque eran borradores de decisiones previas a la definitiva.

**L2 (instrucción siguiente, verbatim):**

> sobre el punto 5: es necesario traducir esas referencias, hazlo en el mejor momento que consideres; y lo del readme, tambien arreglalo cuando consideres. haz el commit y continua con el siguiente paso, espero el documento odd de la feature

**L3 (evidencia, gobernanza migrada):** commit `1ba7a18`. El corpus manual (MEMORY, PROJECT_CONTEXT, conocimiento_*, .agents/rules, .cursor/rules, CLAUDE, GEMINI, documentacion/*) se absorbió en la memoria del proyecto en Engram y se borró. Sobreviven `AGENTS.md` (39 líneas), `backend_api_guide.md`, `README.md` y `.cursorignore`/`.geminiignore`. Las referencias del plan a documentos borrados se tradujeron a «memoria del proyecto» antes del commit.

**L4 (regla nueva de sincronización):** un cambio de contrato HTTP actualiza `backend_api_guide.md`; un hecho durable va a la memoria del proyecto (Engram); `README.md` solo si cambia instalación o descripción. `documentacion/implementado_*.md`, `MEMORY.md`, `PROJECT_CONTEXT.md`, `conocimiento_*.md` y `riesgos_pendientes.md` ya no existen.

**L5 (prerrequisitos §9 pendientes):** `MONGO_URI_TEST` separada de la real; `BETTER_AUTH_SECRET` y `BETTER_AUTH_URL` generados; y confirmación del go para crear la rama `feat/better-auth`. Sin `MONGO_URI_TEST` no se ejecutan T1–T3 y el plan se detiene en T0.

**L6 (base actualizada):** el §1 del plan declara la base en `2392f83` con dos commits sin push; tras la absorción de gobernanza la base real de `feat/better-auth` es `1ba7a18` (tres commits sin push). El plan conserva `2392f83` como referencia histórica y no se reescribe. Además, el §2.5 del plan salta del número 47 al 49: no falta ninguna decisión fuera de la tabla, es un salto de numeración.

**L7 (evidencia, conexión de tests):** `MONGO_URI_TEST` apunta a la base `plantilla_test` del mismo cluster y credenciales, agregada por el humano en `backend/.env`. Verificación ejecutada por el humano con `node --env-file=.env scripts/verificar-mongo-test.mjs`: `OK: conexión establecida con "plantilla_test"`, `ping: {"ok":1}`, `0 colecciones` (se crea al primer insert). El agente no leyó ni manipuló `.env`: el harness bloquea rutas sensibles `.env`, así que la variable y el valor quedan en manos del humano y el script compartido solo consume `process.env`. La guardia del script (`_test`, distinta de `MONGO_URI`, sin `NODE_ENV=production`) se conserva y se traslada a `backend/tests/helpers/db.js` en T1.

**L8 (cierre de T0):** skim completado con `better-auth@1.7.27` pinneado en el sandbox `spike/` (sin tocar `backend/package.json`). Checklist del Sprint 0: **15/15 PASS**, 70/70 aserciones, 0 FAIL. Items 4, 5, 6 y 15 confirmados en el cluster real, base `plantilla_test`: 10/10 PASS (IDs String bidireccionales, 10 campos de dominio con tipo, índice único de `cedula` reutilizado, duplicado rechazado con `11000` sin crear usuario, `populate` con referencia String y huérfana en `null`); limpieza limitada a lo creado. Siete hallazgos convertidos en enmiendas **H-01..H-07** (§S12), que el humano aceptó; dos riesgos nuevos **R-33** y **R-34**. Aprobación del go: **condicionada a H-01, validación de origen en el wrapper, política de contraseña compartida y descarte de `token`**. `spike/` queda sin versionar (sandbox desechable) y el informe se copió a `odd/tasks/migracion-better-auth-spike.md`; el plan se copió a `odd/tasks/migracion-better-auth-plan.md` para que no viva solo en `documentacion/local/` (ignorado). Scratch de mongod de 202 MB eliminado de `/tmp`. Pendiente único: **R-23**, que requiere preview de Vercel con el rewrite `/api/:path*`.

**L9 (cierre de T0 y frontera de commit):** T0 cerrado con el commit `30f65f1` (`docs(odd): registrar el spike de better-auth y congelar el plan versionado`), que incluye los tres documentos de `odd/tasks/` y `backend/scripts/verificar-mongo-test.mjs`. No incluye `spike/` (sandbox desechable, sin versionar) ni `frontend/vercel.json`, que se revirtió a su estado original: el rewrite de Vercel se implementa en T6, cuando exista el host real. Decisión del humano: **el proyecto no tiene despliegue**, todo se prueba en local y el único servicio en la nube es MongoDB Atlas; por eso R-23 pasa a ser gate de T6 y no se despliega nada durante T1–T5. El smoke de tres navegadores se adelanta a T4/T5 contra `localhost`. T1 abre una nueva rebanada de commits: un commit por sprint, como máximo ~400 líneas autoradas por commit.

**L10 (cierre de T1):** T1 cerrado con los commits `5b07435` (`feat(auth): reemplazar JWT por sesiones de better-auth`, 1098 inserciones / 649 borrados en 18 archivos) y `e905409` (`test(auth): cubrir login, sesion, origen y saneamiento`, 804 inserciones en 7 archivos). **Suite verde 32/32 contra Atlas `plantilla_test`**, ejecutada por el humano porque el guard del harness bloquea `.env` para el agente y para los workers. Verificación independiente previa: 6 hallazgos, 4 corregidos, de los cuales 2 eran regresiones de seguridad serias — el chequeo de cuenta inactiva corría antes de autenticar (enumeración) y se había perdido la igualación de tiempos del login. **R-22 queda cerrado por diseño**: se autentica primero, el estado se evalúa después y la sesión recién creada se revoca sin emitir cookie. **R-34 corregido** (`mongoSanitize` después de `express.json`); **R-33 sigue abierto**.

Hallazgo durable de T1: `express-mongo-sanitize@2.2.0` con opciones por defecto **borra** las claves con `$`, no las renombra a `_where`; con `minimize: true`, un body que queda vacío no persiste `detalles.body`. El test de H-04 se reescribió sin dependencia de la base y con control diferencial (con el orden invertido `$where` sí llega a la ruta).

Puente T1→T3 declarado: `auditoria.model.js` sigue declarando `usuario_id` como `ObjectId` con `ref:'User'` mientras better-auth emite IDs String de 32 caracteres; T3 migra a `usuario_id: String` y ajusta `detalles`. Consecuencia conocida: en esta rama intermedia la auditoría de peticiones autenticadas no es confiable.

Tamaño de rebanada: T1 excedió la guía de ~400 líneas (1098 + 804). Desde T2 el corte es por concepto — modelo y repositorio / provisión y servicio / endpoints y validación / tests — para que cada commit se pueda revisar solo. `backend/.env.example` quedó fuera de los commits de T1 porque el guard del harness también bloquea stagear rutas `.env*`: se agrega en un commit `chore(config)` cuando el humano lo deje staged.

**L11 (cierre de T2):** T2 cerrado en siete commits — `9865d2c` (config del ejemplo), `fdae44a` (modelo y repositorio), `43bf33a` (provisión dual y política compartida), `d60b395` (alta, reset y revocación), `cf254da` (cambio de contraseña propio y revocación real), `2cfac67` (tests) y `6a5e314` (guía de API). **Suite: 83 tests, 82 PASS y 1 fallo**, y el fallo estaba en el propio test, no en el producto: `profile.test.js` asumía la forma de `iniciarSesion` sobre la fixture `sesionDirecta`, y luego comprobaba la cookie rotada *después* de otro login. Corregido el archivo, `5/5 PASS` contra Atlas. Verificación independiente previa: un hallazgo **alto** (alta por invitación dejaba una cuenta huérfana si el envío fallaba) corregido con compensación vía `internalAdapter.deleteUser`, más cuatro medios (presupuesto de `authLimiter` al límite, costura de recuperación anunciando rutas inexistentes, guía de API obsoleta, mapeo de 401/403 de la librería) y dos suites nuevas sin base (política de contraseña e ID).

Comportamiento confirmado que no es defecto: la **sesión única** (S1/R-28) hace que la cookie rotada por un cambio de contraseña deje de valer en cuanto hay otro login; el hook `session.create.before` la invalida. Deuda declarada para T3: el seed está roto a propósito (ya no existe `userRepository.create` y escribirlo con `strict:false` guardaría la contraseña en texto plano). Deuda aceptada y revisable: el reset propio del admin lo deja deslogueado sin cambiar la contraseña; y el orden revocar-antes-de-guardar es intencional (fail-safe).

**T3 pendiente:** auditoría (`usuario_id` String con `ref:'User'`, acciones `PASSWORD_CHANGE` y `SESSION_REVOKE`, PII enmascarada, `detalles.origin` en `self` y `admin-reset`), seed con `provisionUser` y script de limpieza con guardia `_test`. Es lo que devuelve la app a un estado probable en local.

**L12 (cierre de T3 y blindaje del ruteo de base):** T3 cerrado en seis commits (`99ba603` a `6053a06`): auditoría con `usuario_id` String, ocho acciones, PII enmascarada — incluido `identifier`, que filtraba el email intentado en claro en cada fila de login —, `origin` y `motivo`, DTO y filtros sobre IDs String, seed explícito y limpieza con guardias. **Suite 117/117 contra Atlas.**

Incidente: un worker ejecutó `node scripts/seed.js`, que cargaba `.env` por su cuenta, y sembró un admin en la base **real** `plantilla`. El humano lo aceptó por tratarse de una plantilla y pidió blindar el ruteo. Queda como regla de proceso: los subagentes no ejecutan nada que cargue `.env` ni nada que conecte a una base; la suite la corre el humano.

Blindaje (`T3.5`, commits siguientes): `src/infrastructure/database/destino-bd.js` es el **único** lugar donde se decide la base — `app` → `MONGO_URI` y prohibido con `NODE_ENV=test`; `tests` y `limpieza` → `MONGO_URI_TEST` con sufijo `_test`, distinta de `MONGO_URI` y sin producción; `seed` → `MONGO_URI` sólo con `--confirmar-base-real` — más `verificarConexion`, que compara la base realmente resuelta. Se eliminaron las cuatro copias de guardias. `limpiar-datos.js` ya no crea colecciones ausentes (`listCollections` previo): eso era lo que materializaba `users`, `sessions`, `accounts` y `tokenblacklists`.

Colecciones: `user` (singular) es la vigente de better-auth y la que usa el modelo; `users` (plural) es la heredada de la etapa JWT y quedó inalcanzable — un admin ahí no puede iniciar sesión porque no tiene fila en `account`. `auditorias` sigue vigente, y `session`/`account`/`verification` son las de better-auth. El admin sembrado por accidente vive en `user`, no en `users`.

**L13 (T5 y apertura de T6):** T5 cerrado en dos commits (`b38634b` UI alineada con las capacidades del servidor, `7ed3a30` exención de 401 por ruta exacta), con `pnpm build` verificado por el agente. **Revisión RDD aprobada** (`review-3d3ecb5f42047af2`, tier alto, 21 archivos, 1401 líneas) con tres sugerencias informativas: `forgot-password` enmascara también los 5xx y las caídas de red como éxito (compromiso anti-enumeración intencional), los modales de confirmación se tragan las excepciones y dependen de que el llamador avise, y la contraseña temporal queda en el portapapeles del sistema al cerrar el modal. Bug real encontrado y cerrado dentro del sprint: **editar un usuario fallaba siempre** porque el formulario seguía enviando `cedula` y el backend la rechaza por inmutable; ahora se muestra solo lectura en edición y no viaja en el payload.

T6 abierto: política de registro de errores en `errorHandler` (`esErrorEsperado`): un 401 de `/auth/me` sin cookie es flujo normal, así que los 4xx operacionales dejan una línea silenciosa en desarrollo y nada en producción, mientras los 5xx y los errores no controlados conservan el stack. Cuatro pruebas sin base. Grep de cierre sin código muerto: solo quedan comentarios que documentan la ausencia de `/auth/refresh`, `jsonwebtoken`, `TokenBlacklist` y `CACHE_USER_SESSION_TTL`. Sandbox `spike/` eliminado. Suite 160/160 verde y smoke local en tres navegadores reportado OK por el humano antes de este cambio; falta la corrida final que incluya las pruebas nuevas.

**L14 (cierre de T6):** T6 cerrado con **suite 164/164 verde** contra Atlas `plantilla_test` y smoke local en tres navegadores sin hallazgos. Commits: `5cff73e` (política de registro de errores), `26deb77` (ejemplo de entorno alineado: fuera `JWT_*` y `CACHE_USER_SESSION_TTL`, dentro `BETTER_AUTH_*` y `AUTH_EMAIL_ENABLED`) y un commit de documentación que corrige la referencia a JWT del README y fija por contrato que `onConfirm` del modal debe notificar su propio error. Grep de cierre sin código muerto; sandbox `spike/` eliminado; guía de API sincronizada durante T2 y T3.

**Estado final de la migración:** backend y frontend funcionan con sesión por cookie, sin JWT, sin bcrypt, sin `localStorage` con credenciales y sin caché de compuerta. R-22 cerrado por diseño; R-34 corregido; R-33 (rate limit detrás de proxies) y R-23 (cookie a través del rewrite de Vercel) quedan abiertos como gates de despliegue, no de código: el proyecto no tiene despliegue y todo se valida en local. El rewrite de `frontend/vercel.json` queda documentado para cuando exista el host real; `VITE_API_URL` debe quedar vacío en producción. Riesgos nuevos registrados: R-33, R-34.

**RDD:** aprobados el ruteo de base (T3.5), T4 y T5. Sin revisar: T1, T2, T3 (el candidato acumulado excede el presupuesto del revisor; requiere worktree por frontera o dejarlo al gate de despliegue) y T6 (documentación y política de log).

**Propuesta de entrega:** rama `feat/better-auth` con 33 commits desde `1ba7a18`; no se pushea ni se abre PR sin instrucción explícita. Si se entrega, conviene partirla en slices encadenados por sprint (T1/T2/T3/T4/T5/T6) en lugar de un único diff de más de 11.000 líneas.
