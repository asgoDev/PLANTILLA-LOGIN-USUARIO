# Spike de Better Auth — Sprint 0 (T0, bloqueante)

> Documento de salida del Sprint 0 del plan `documentacion/local/plan-implementacion-better-auth-definitivo.md`.
> Decisión final al pie: **go** condicionado. Nada de este spike se ejecutó contra `backend/`, `frontend/` ni contra variables de `.env` reales.
> Sandbox aislado: `spike/` (paquete privado, lockfile propio, sin workspace raíz).

---

## 1. Versión fijada y entorno

| Dato | Valor | Fuente |
|---|---|---|
| Versión de `better-auth` | **1.7.27** (exacta, sin `^`) | `pnpm view better-auth version` y `spike/package.json` |
| `engines` declarado por el paquete | **ninguno** (`engines` ausente en el `package.json` publicado) | `node_modules/better-auth/package.json` |
| `peerDependencies` relevantes | `mongodb: ^6.0.0 \|\| ^7.0.0` (opcional, solo con adapter Mongo) | idem |
| Adapter de MongoDB incluido | `@better-auth/mongo-adapter@1.7.27` (dependencia propia del paquete) | idem |
| Adapter en memoria incluido | `@better-auth/memory-adapter@1.7.27` | idem |
| Node usado en el spike | `v26.13.1` | `node --version` |
| Node del backend | `>=18.0.0` (declarado) | `backend/package.json` |

Consecuencias de entorno (verificadas, no supuestas):

- `better-auth` **no declara `engines`**, así que no impone una versión mínima de Node. La restricción real la impone el resto del stack: el plan usa `node --env-file` (Node ≥ 20.6) y `node --test` (Node ≥ 18/20).
- El adapter Mongo exige `mongodb ^6 || ^7` como peer. El backend trae `mongoose 8.9.5` (driver `mongodb 6.12`), de modo que el peer se satisface; el spike usó el driver vía `mongoose.connection.db` sin agregar `mongodb` como dependencia directa.
- El sandbox declara `engines: node >= 20` por coherencia con `--env-file`; no es un requisito de `better-auth`.

Dependencias instaladas solo en `spike/`: `better-auth@1.7.27`, `express@4.21.2`, `cookie-parser@1.4.7`, `express-mongo-sanitize@2.2.0`, `helmet@8.2.0`, `mongoose@8.9.5`.

---

## 2. Cómo se ejecuta el spike

Desde `spike/`:

```bash
pnpm install --frozen-lockfile     # solo la primera vez
node exp-01-api-surface.mjs        # item 1
node exp-02-wrappers-express.mjs   # items 2, 3, 12
node exp-03-seguridad-middleware.mjs  # item 13
node exp-05-origin-y-proxy.mjs     # item 14
node exp-06-sesion-y-cookie.mjs    # items 7, 8, 9, 10, 11 (adapter en memoria)
node exp-04-mongo.mjs              # items 4, 5, 6, 15 (requiere MongoDB de tests)
```

Cada script imprime una línea `PASS` / `FAIL` / `PENDING` por aserción con su motivo, y un resumen final. El código de salida es `1` si hay al menos un `FAIL`. Los experimentos 01, 02, 03, 05 y 06 no necesitan base de datos (adapter en memoria o Express puro); el 04 se niega a correr sin `MONGO_URI_TEST`.

### Comando exacto para la parte que depende de la base de datos

```bash
cd spike
node --env-file=../backend/.env exp-04-mongo.mjs
```

El agente **no leyó** `backend/.env` ni `backend/request.http`. El script consume `process.env.MONGO_URI_TEST` y aplica cuatro guardas antes de abrir la conexión: aborta si la variable falta, si `NODE_ENV=production`, si la URI es idéntica a `MONGO_URI` y si el nombre de la base no termina en `_test`. Redacta la URI, el usuario, la contraseña y el host en cualquier mensaje de error. Solo limpia lo que creó: elimina las colecciones que no existían antes de la corrida y, en colecciones preexistentes, borra únicamente los documentos de esta corrida.

---

## 3. Resultado del checklist (Sprint 0)

Resumen: **15 de 15 items PASS**, **0 FAIL**, **1 verificación externa PENDING** (R-23, rewrites de Vercel en preview) y **1 confirmación pendiente en Atlas** (misma corrida del 04 sobre el cluster real). Total de aserciones ejecutadas: **70 PASS / 0 FAIL**.

Los items 4, 5, 6 y 15 se ejecutaron contra un **MongoDB 8.0 local** (standalone, `127.0.0.1`, base `plantilla_test`, sin credenciales) levantado en directorio temporal. Es evidencia real del adapter y de la convivencia con Mongoose; falta la confirmación en el cluster de Atlas con el comando de arriba. El detalle de qué se probó en cada caso está en §5.

| # | Item del checklist | Estado | Evidencia observada |
|---|---|---|---|
| 1 | Superficie de `auth.api`: `signInEmail`, `signUpEmail`, `getSession`, `signOut`, `createUser`, `setUserPassword` | **PASS** | `exp-01`: los cuatro primeros son `function` con y sin plugin; `createUser` y `setUserPassword` solo existen con el plugin `admin` (`typeof undefined` sin él), como se espera. `auth.api` expone 46 métodos; los 8 auxiliares que S2 necesita (`revokeSessions`, `revokeUserSessions`, `setPassword`, `changePassword`, `listUsers`, `setRole`, `updateUser`, `deleteUser`) están presentes. El plugin `admin` no agrega colecciones: siguen siendo `user`, `session`, `account`, `verification`. |
| 2 | Montaje por wrappers con `asResponse:true` y reenvío manual de `Set-Cookie`; sin handler nativo | **PASS** | `exp-02`: `asResponse:true` devuelve un `Response` con `Set-Cookie`; el wrapper lo copia con `res.append('set-cookie', …)` y los atributos son idénticos a la llamada directa. `200` con `{user, sessionExpiry}` y **sin** `accessToken`/`token`. La cookie reenviada autentica `GET /api/auth/me`. Las rutas nativas `ok`, `get-session` y `sign-in/email` responden `404 ROUTE_NOT_FOUND`. |
| 3 | `POST /api/auth/sign-up/email` → 404 y `POST /api/auth/refresh` → 404 | **PASS** | `exp-02`: ambas responden `404` con el envelope `{success:false, code:'ROUTE_NOT_FOUND'}` y el intento de registro **no crea filas** en `user`. |
| 4 | Adapter MongoDB con `_id` String conviviendo con Mongoose `_id: String, strict: false` (bidireccional) | **PASS** (MongoDB local) | `exp-04`: `_id` persistido como String de 32 caracteres alfanuméricos; Mongoose lee los 17 campos (los 10 de dominio incluidos) sin perder ninguno; un `updateOne` de Mongoose lo ve `auth.api`; una escritura de `auth.api.updateUser` la ve Mongoose. **Requiere el hallazgo H-01** (`advanced.database.generateId` como función): con la configuración por defecto el `_id` sale `ObjectId` y este item falla. |
| 5 | `additionalFields` acepta los 10 campos de dominio | **PASS** (MongoDB local) | `exp-04`: `nombre`, `apellido`, `cedula`, `fechaNacimiento`, `role`, `estado`, `debeCambiarPassword`, `telefono`, `direccion`, `fotoPerfil` persisten con su tipo (`fechaNacimiento` como `date`, `debeCambiarPassword` como booleano) y `auth.api` los devuelve los 10. |
| 6 | Índice único de `cedula` fuera de better-auth no rompe el alta | **PASS** (MongoDB local) | `exp-04`: si no existe un índice único equivalente se crea `{cedula:1},{unique:true}`; si ya existe uno equivalente se **reutiliza** en lugar de duplicarlo. El alta con cédula nueva funciona; la cédula duplicada se rechaza con código `11000`, queda **un solo** documento con esa cédula y **ningún** documento con el email del intento. |
| 7 | Plugin `admin` cargado solo en servidor, sin exponer sus rutas | **PASS** | `exp-06`: 7 métodos de admin disponibles en servidor; `GET/POST` a `/api/auth/admin/{list-users,create-user,set-user-password,set-role}` responden `404`. `createUser` funciona **sin** sesión; `setUserPassword` exige sesión de admin en `headers` (sin ella: `UNAUTHORIZED`) y con ella aplica el cambio. `revokeUserSessions` invalida la sesión del usuario objetivo en la misma operación. |
| 8 | `disableSignUp` efectivo; registro público imposible | **PASS** | `exp-06`: `auth.api.signUpEmail` → `400 EMAIL_PASSWORD_SIGN_UP_DISABLED` sin crear filas; la ruta pública `POST /api/auth/sign-up/email` → `404` sin crear filas; el alta administrativa (`createUser`) **sigue funcionando** con el flag puesto, que es de lo que depende `provisionUser`. |
| 9 | Sesión única con hook `session.create.before` | **PASS** | `exp-06`: el hook se dispara en cada creación; el segundo login invalida la cookie anterior (`getSession` → `null`, `GET /api/auth/me` → `401`) y deja **una** fila `session` para ese usuario. Control sin hook: dos sesiones válidas a la vez, lo que confirma que la revocación **no es nativa** (R-28 vigente). |
| 10 | `expiresIn` = 8 h, `updateAge` = `expiresIn`, cookie persistente con `Max-Age=28800` | **PASS** | `exp-06`: `sessionConfig.expiresIn = 28800` y `updateAge = 28800`; `expiresAt - createdAt = 28800 s`; dos `getSession` seguidos no cambian `expiresAt` (sin renovación deslizante); `Set-Cookie` con `Max-Age=28800` (persistente, no de sesión). |
| 11 | Atributos de cookie en un login real: `HttpOnly`, `Secure` en config tipo producción, `SameSite=Lax`, `Path`, `Max-Age` | **PASS** | `exp-06`: desarrollo (`baseURL` http) → `better-auth.session_token=<redactado>; Max-Age=28800; Path=/; HttpOnly; SameSite=Lax`. Producción (`baseURL` https) → `__Secure-better-auth.session_token=<redactado>; Max-Age=28800; Path=/; HttpOnly; Secure; SameSite=Lax`. |
| 12 | `GET /api/auth/capabilities` → `{ emailEnabled:false, recoveryEnabled:false }` | **PASS** | `exp-02`: `data` es exactamente `{"emailEnabled":false,"recoveryEnabled":false}`, envelope `{success,data}`, sin PII, pública y estable ante cabeceras arbitrarias (el flag vive solo en el servidor, R-32). |
| 13 | `helmet` y `express-mongo-sanitize` no alteran los wrappers | **PASS** | `exp-03`: con y sin ambos middlewares el login es `200`, `data.user` idéntico y atributos de cookie idénticos; `helmet` no elimina `Set-Cookie`; la cookie sigue autenticando `GET /api/auth/me`; un body con operadores no produce `500` ni sesión. Hallazgo H-04 sobre el orden de `mongoSanitize`. |
| 14 | Propagación de `Origin` e IP real detrás del proxy | **PASS** | `exp-05`: better-auth ve el `Origin` que reenvía el wrapper; `Origin` no confiable → `403 INVALID_ORIGIN` sin `Set-Cookie` y sin fila `session`; `trust proxy=1` + `X-Forwarded-For` de un salto → `req.ip=203.0.113.9` = `session.ipAddress`. Hallazgos H-02 (la validación de `Origin` no ocurre en `auth.api`) y H-03 (IP tomada del XFF crudo). |
| 15 | `populate` de Mongoose con referencia `_id` String | **PASS** (MongoDB local) | `exp-04`: `auditoria_spike.usuario_id` (`String`, `ref:'User'`) poblado devuelve el usuario de better-auth; una referencia huérfana deja `usuario_id: null` sin lanzar. |

### Verificación externa que queda PENDING

| Item | Estado | Motivo y qué debe verificar el humano |
|---|---|---|
| R-23 — `Set-Cookie` a través del rewrite de Vercel → Render | **PENDING** | Requiere un despliegue de preview; el agente no puede desplegar. Con `frontend/vercel.json` con `"/api/:path*" → https://<backend>.onrender.com/api/:path*` **antes** del fallback SPA, hacer login desde el preview y comprobar en la respuesta: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Max-Age=28800`, que el navegador la guarda y que `GET /api/auth/me` responde `200` en Chrome, Safari y Firefox. Si `Secure` o `Path` no llegan intactos, el mismo-origen no está resuelto y `SameSite=Lax` no debe activarse. |

---

## 4. Hallazgos que modifican decisiones del plan

### H-01 (bloqueante si se ignora) — `_id` String no es el comportamiento por defecto del adapter Mongo

El adapter Mongo genera `new ObjectId().toString()` y **convierte** el id a `ObjectId` al insertar: el `_id` guardado es `ObjectId` y `session.userId`/`auditoria.usuario_id` también. Un modelo Mongoose con `_id: String` **no encuentra** esos documentos, porque la consulta por String no castea a `ObjectId`.

Solución verificada: definir `advanced.database.generateId` como **función** (no `'uuid'`, que persiste un BSON `UUID` binario). Con `() => randomBytes(16).toString('hex')` el `_id` es String de 32 caracteres alfanuméricos — exactamente el *shape* que el plan ya exige en `user.repository.js` — y `session.userId` también es String.

Impacto: el plan (§2.2 #6, #7 y Anexo A) debe declarar `advanced.database.generateId` como configuración obligatoria de `better-auth.js`. Sin esto, S1 no arranca.

### H-02 — La validación de `Origin` de better-auth **no** se aplica en `auth.api`

`originCheckMiddleware` vive en el handler HTTP nativo, que el plan decide **no montar**. Una llamada `auth.api.signInEmail({ headers })` con `Origin: https://evil.example.test` responde `200`. Por tanto la decisión «CSRF: validación de `Origin` de Better Auth» (§2.3 #22) se cumple **solo si el wrapper valida**; `context.isTrustedOrigin(origen)` está disponible y rechaza/acepta correctamente (probado en `exp-05`). El bug de seguridad que esto evita es real: sin la guarda, ninguna mutación queda protegida por `Origin`.

### H-03 — La IP de la sesión se toma del `X-Forwarded-For` crudo, ignorando `trust proxy`

- XFF de un salto → `session.ipAddress` = el valor del XFF = `req.ip`. Correcto.
- Sin `trust proxy`, un cliente puede **falsificar** `session.ipAddress` (`req.ip` era `127.0.0.1` y la sesión quedó con la IP inventada).
- XFF de varios saltos (`cliente, proxy`) → `req.ip` es el salto proximal (`10.0.0.5`, no falsificable) pero `session.ipAddress` queda **vacío**, porque better-auth descarta el valor múltiple.

Mitigación verificada: `advanced.ipAddress.ipAddressHeaders = ['x-real-ip']` y que el wrapper fije `x-real-ip = req.ip`; la sesión registra entonces el IP normalizado por Express. Decisión pendiente del humano: si la IP de sesión se audita, aplicar la mitigación; si no, dejar el default documentando la limitación.

### H-04 — `mongoSanitize()` antes de `express.json()` no sanea el body

`backend/src/server.js` monta `mongoSanitize()` antes del parser JSON, así que en el body sobreviven las claves con operador (`$where`, etc.); la query sí se limpia. En el orden inverso (después de `express.json()`), el body queda limpio y una contraseña legítima con `$` sigue funcionando. **No es un FAIL del item 13** (los wrappers no se alteran y una petición con operadores no produce `500` ni sesión), pero sí una corrección de una línea recomendada en S1: mover `mongoSanitize()` después de `express.json()`. La barrera real sigue siendo Zod.

### H-05 — `signInEmail` devuelve `token` en el cuerpo

La respuesta de `auth.api.signInEmail` incluye `token` (el token de sesión) además de `user`. El wrapper **debe** descartarlo: `exp-02` verifica que el cuerpo entregado al cliente solo tiene `user` y `sessionExpiry` y ninguna clave `token`/`accessToken`/`refreshToken`. Un wrapper descuidado reintroduce R-01 por la puerta de atrás.

### H-06 — Los endpoints de admin exigen sesión de admin; `createUser` no

`setUserPassword`, `setRole`, `banUser`, `listUsers` y `revokeUserSessions` usan `adminMiddleware`, que exige una sesión válida de rol admin en `headers`. `createUser` **no** exige sesión. Impacto en S2: `provisionUser` puede crear usuarios sin contexto de admin, pero el reset de contraseña y la revocación deben reenviar las cabeceras del admin que ejecuta la operación (o usar el adapter interno, decisión de S2).

### H-07 — R-27 confirmado empíricamente

`setUserPassword` acepta `aaaaaaaa` (8 caracteres, sin mayúscula ni número), la deja activa y permite iniciar sesión con ella. better-auth solo valida longitud (`minPasswordLength`). La mitigación del plan —`validatePasswordPolicy` compartido antes de llamar— es **obligatoria**, no defensiva.

### H-08 — Detalles de configuración que el plan debe fijar explícitamente

- `rateLimit.enabled` es `true` por defecto cuando el entorno es producción: hay que poner `rateLimit: { enabled: false }` (decisión §2.3 #24) o el propio better-auth empezaría a limitar.
- Con `baseURL` https el nombre de cookie cambia a `__Secure-better-auth.session_token`. Nada del contrato debe depender del nombre: el wrapper reenvía `req.headers.cookie`.
- `session.disableSessionRefresh` existe como endurecimiento adicional (visto en el paquete, **no verificado** en el spike); con `updateAge = expiresIn` la renovación ya no ocurre.
- `session.create.before` debe llamar a `internalAdapter.deleteUserSessions(userId)`; `deleteSessions` espera un arreglo y falla con `Value must be an array`.

---

## 5. Evidencia por experimento

Salida resumida (una línea por aserción, valores de cookie siempre redactados):

```text
exp-01: PASS=8  FAIL=0  PENDING=0   (item 1)
exp-02: PASS=12 FAIL=0  PENDING=0   (items 2, 3, 12)
exp-03: PASS=8  FAIL=0  PENDING=0   (item 13)
exp-05: PASS=9  FAIL=0  PENDING=0   (item 14)
exp-06: PASS=23 FAIL=0  PENDING=0   (items 7, 8, 9, 10, 11)
exp-04: PASS=10 FAIL=0  PENDING=0   (items 4, 5, 6, 15; MongoDB 8.0 local)
```

Detalle de las líneas más relevantes:

```text
PASS [1] auth.api.signInEmail :: typeof=function; presente tambien sin el plugin admin
PASS [1] auth.api.createUser :: typeof=function; provisto por el plugin admin (typeof=undefined sin el plugin)
PASS [2] el wrapper copia cada Set-Cookie a la respuesta de Express :: 1 Set-Cookie con atributos identicos a la llamada directa
PASS [2] handler nativo no montado: GET /api/auth/get-session :: 404 ROUTE_NOT_FOUND (solo existen las rutas wrapper)
PASS [3] POST /api/auth/sign-up/email -> 404 :: 404 con envelope { success:false, code:ROUTE_NOT_FOUND }
PASS [13] helmet + mongoSanitize no alteran la respuesta del wrapper :: 200 en ambos; data.user identico; Set-Cookie con atributos identicos
PASS [14] auth.api NO valida Origin por si solo (requiere la guarda del wrapper) :: auth.api con Origin no confiable respondio 200
PASS [14] XFF de varios saltos: req.ip es el salto proximal y la sesion queda sin IP :: req.ip=10.0.0.5 pero session.ipAddress=""
PASS [7] createUser NO exige sesion de admin; setUserPassword si la exige :: setUserPassword sin sesion devuelve UNAUTHORIZED
PASS [7] R-27 confirmado: setUserPassword acepta una contrasena que viola la politica del dominio
PASS [9] el segundo login invalida la primera sesion :: cookie A -> getSession null; cookie B -> sesion valida
PASS [10] getSession no renueva la sesion (sin renovacion deslizante) :: expiresAt estable en dos lecturas consecutivas
PASS [11] config tipo produccion (baseURL https): Secure presente :: Secure, HttpOnly, SameSite=Lax, Path=/, Max-Age=28800
PASS [4] better-auth escribe `_id` String en la coleccion user :: _id String de 32 caracteres alfanumericos; claves: 17
PASS [6] una cedula duplicada se rechaza y no crea un segundo usuario :: rechazo con 11000; 1 solo documento con esa cedula
PASS [15] populate funciona con referencia de _id String :: auditoria.usuario_id String -> populate devuelve el usuario
```

`Set-Cookie` observados (valores redactados a propósito):

```text
desarrollo:  better-auth.session_token=<redactado>; Max-Age=28800; Path=/; HttpOnly; SameSite=Lax
produccion:  __Secure-better-auth.session_token=<redactado>; Max-Age=28800; Path=/; HttpOnly; Secure; SameSite=Lax
```

---

## 6. Lo que queda en manos del humano

1. **Corrida en Atlas** (confirma los items 4, 5, 6 y 15 sobre el cluster real y verifica las guardas con la URI real):

   ```bash
   cd spike
   node --env-file=../backend/.env exp-04-mongo.mjs
   ```

   Esperado: `PASS=10 FAIL=0 PENDING=0` y una línea de limpieza que solo toque lo creado (`drop user | drop session | drop account | drop verification | drop auditoria_spike` si la base estaba vacía). Si la base ya tuviera colecciones, el script informa `deleteMany` por colección en lugar de `drop`.

   La limpieza se verificó en los dos escenarios contra un MongoDB local: base vacía (elimina las colecciones creadas) y base con colecciones y documentos preexistentes (borra únicamente sus propios documentos y reutiliza el índice único de `cedula` si ya existía).

2. **R-23 en preview** (§3): rewrite de Vercel antes del fallback SPA, login desde el preview y comprobación de `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Max-Age=28800`, persistencia real de la cookie y `GET /api/auth/me` = `200` en Chrome, Safari y Firefox.

Ninguno de los dos bloquea las decisiones de diseño; ambos son requisitos de la compuerta de S0 tal como está escrita.

---

## 7. Riesgos residuales

| ID | Riesgo | Estado tras el spike |
|---|---|---|
| R-23 | `Set-Cookie` no sobrevive al rewrite de Vercel | **Abierto** — PENDING, requiere preview |
| R-24 | Drift entre el esquema de Better Auth y el modelo Mongoose | **Atenuado y probado** — `strict:false` conserva los 17 campos en ambos sentidos (MongoDB local); falta la corrida en Atlas |
| R-26 | Divergencia de versión de `better-auth` | **Cerrado en el sandbox** — versión exacta `1.7.27`; S1 debe fijar la misma cadena sin `^` |
| R-27 | `setUserPassword` se salta la política | **Confirmado empíricamente (H-07)** — la mitigación del plan es obligatoria |
| R-28 | La revocación por nuevo login no es nativa | **Confirmado** — sin el hook dos sesiones siguen vivas; con el hook queda una sola fila `session` por usuario |
| R-33 (nuevo) | Sin guarda en el wrapper no hay validación de `Origin` (H-02) | **Abierto** — acción obligatoria en S1 |
| R-34 (nuevo) | `session.ipAddress` es falsificable y queda vacío con XFF múltiple (H-03) | **Abierto** — mitigación verificada disponible |
| R-35 (nuevo) | `mongoSanitize()` no sanea el body en el orden actual (H-04) | **Abierto** — corrección de una línea en S1; Zod sigue siendo la barrera real |
| R-36 (nuevo) | `_id` sale `ObjectId` si no se configura `generateId` como función (H-01) | **Abierto** — configuración obligatoria en S1 |
| R-37 (nuevo) | `signInEmail` devuelve `token` en el cuerpo (H-05) | **Abierto** — el wrapper debe descartarlo; ya verificado que se descarta |
| R-38 (nuevo) | Endpoints de admin exigen sesión de admin en `headers` (H-06) | **Abierto** — decisión de S2 sobre cómo se propaga el actor |

Riesgos que este spike **no** cubre: rendimiento (una lectura por request, §4 del plan), migración de datos, y comportamiento de `debeCambiarPassword` en la compuerta (es código de S1, no de better-auth).

---

## 8. Recomendación

### **go** — con cuatro condiciones obligatorias antes de escribir código de producto

Razones del go:

- Los seis métodos de `auth.api` que el plan necesita existen en la configuración elegida, y los dos que vienen del plugin `admin` quedan solo del lado servidor.
- El montaje por wrappers con `asResponse:true` y reenvío manual de `Set-Cookie` funciona, entrega exactamente los atributos exigidos (`HttpOnly`, `Secure` en producción, `SameSite=Lax`, `Path=/`, `Max-Age=28800`) y deja el handler nativo sin montar (`sign-up/email` y `refresh` → `404`).
- La sesión única con `session.create.before` funciona y se demostró que **sin** hook la revocación no ocurre: R-28 queda cuantificado.
- `disableSignUp` convive con el alta administrativa, que es la base de `provisionUser`.
- La convivencia `_id` String ↔ Mongoose `strict:false` funciona en ambos sentidos y el `populate` de auditoría resuelve con referencia String.

Condiciones (ninguna es opcional):

1. **H-01**: declarar `advanced.database.generateId` como función en `better-auth.js`. Sin esto, el `_id` es `ObjectId` y el plan entero se cae en S1.
2. **H-02**: la validación de `Origin` se implementa en el wrapper con `context.isTrustedOrigin()`; no se puede delegar en better-auth porque su handler no se monta.
3. **H-07 / R-27**: `validatePasswordPolicy` se ejecuta antes de cualquier `setUserPassword`, incluido el reset administrativo.
4. **H-05**: los wrappers construyen la respuesta desde cero (`{user, sessionExpiry}`); nunca reenvían el cuerpo de `auth.api`.

Condiciones de cierre de S0 (no de diseño): la corrida de `exp-04` contra Atlas y la verificación de R-23 en un preview. Si R-23 falla — `Set-Cookie` degradado por el rewrite —, el plan no puede activar `SameSite=Lax` y hay que resolver el same-origen antes de S1; en ese escenario la recomendación pasa a **no-go**.

Ninguna aserción quedó en `FAIL`. La versión fijada —`better-auth@1.7.27` exacta— es la que debe copiarse a `backend/package.json` al abrir S1.
