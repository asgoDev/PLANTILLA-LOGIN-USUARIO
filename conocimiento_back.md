# Conocimiento Backend — Plantilla Login & Control de Usuarios

> Memoria de largo plazo del backend. No es un changelog.
> Registra decisiones, invariantes, contratos y trampas verificadas.
> Última revisión: 2026-11-05.
> Contrato HTTP detallado: [`backend_api_guide.md`](./backend_api_guide.md).

---

## 1. Identidad técnica y flujo de una petición

- Node.js `>=18`, ES Modules, Express 4, Mongoose 8, Zod 3, JWT, bcrypt, ioredis.
- Composición manual en `backend/src/container.js`; no hay framework de DI ni capa de casos de uso separada.
- Flujo: `Route -> authenticate/authorize -> validate(Zod) -> Controller -> Service -> Repository -> Mongoose Model -> DTO -> envelope`.
- `server.js` monta middlewares globales, crea el router y arranca tras conectar MongoDB y Redis.
- El router padre vive en `src/routes/index.js`; v1 en `src/routes/v1/index.js`.
- `/api/v1/*` es explícito; `/api/*` es alias de la misma instancia de v1; `/api/health` no está versionado.

## 2. Módulos y responsabilidades

| Módulo | Ruta base | Responsabilidad |
|---|---|---|
| `auth` | `/api/auth` | Login, refresh, logout, sesión actual |
| `users` | `/api/users` | CRUD administrativo de usuarios |
| `dashboard` | `/api/dashboard` | Selección de provider por rol |
| `auditoria` | `/api/auditoria` | Consulta de logs; el middleware global los escribe |
| `profile` | `/api/profile` | Datos propios, foto y cambio de contraseña |

Cada módulo expone controller, service, repository/model y validation cuando aplica. Las rutas son factories que reciben el controller desde el contenedor.

## 3. Contrato HTTP: formas de respuesta y códigos

### 3.1 Envelope exitoso

```json
{ "success": true, "message": "opcional", "data": {} }
```

Listas paginadas añaden:

```json
{ "success": true, "data": [], "pagination": { "total": 0, "page": 1, "limit": 20, "pages": 0 } }
```

### 3.2 Errores

`AppError(message, statusCode, code)` produce `{ success: false, message, code? }`.
El `errorHandler` también cubre:

- Zod: `400` con `{ success: false, message: "Error de validación", errors: [{ campo, mensaje }] }`.
- Mongoose `ValidationError`: `400` con el mismo formato de `errors`.
- Duplicado `11000`: `409` con mensaje del campo duplicado.
- `CastError`: `400` con ID inválido.
- JSON malformado: `400`.
- Fallback: `500`; en producción oculta el mensaje interno.

Los rechazos de `authenticate`/`authorize`, rate limit y 404 pasan por `errorHandler` y usan `{ success: false, message, code? }`. `errors` se conserva para validaciones. Ver R-07.

### 3.3 DTOs

- `toUserDTO`: `id`, nombre, apellido, cédula, fechaNacimiento, email, role, estado, teléfono, dirección, foto, timestamps.
- `toSessionUserDTO`: `id`, nombre, apellido, email, role, foto y `debeCambiarPassword`.
- `toAuditoriaDTO`: normaliza `_id` a `id`, `usuario_id` a objeto `usuario` o ID, y conserva contexto HTTP.
- `paginatedResponse` y `successResponse` son los únicos constructores de envelope exitoso.

## 4. Autenticación y sesión

- Login acepta `identifier` (email o cédula `V-`/`E-` con 6 a 9 dígitos) y password mínimo 8.
- El seed requiere `SEED_PASSWORD` fuerte y no acepta los defaults conocidos anteriores; el admin del seed y todo usuario recién creado debe cambiarla al primer login.
- Mientras `pwdChange` sea verdadero, el servidor solo permite `GET /auth/me`, `POST /auth/logout` y `PUT /profile/password`; el cambio quita `debeCambiarPassword` y el frontend cierra sesión.
- El servicio hace `comparePassword` incluso si el usuario no existe, usando un hash dummy, para reducir enumeración por tiempo.
- Usuario inactivo: `403 ACCOUNT_DISABLED`; credenciales inválidas: `401 INVALID_CREDENTIALS`.
- **Trampa:** el estado `inactivo` se comprueba antes de validar la contraseña, así que un identificador válido revela que la cuenta está desactivada (R-22).
- JWT payload: `{ id, role, pwdChange }`; el último claim refleja el estado actual de cambio obligatorio.
- Access token: 15 min por defecto (`JWT_ACCESS_EXPIRES`).
- Refresh token: 8 h por defecto (`JWT_REFRESH_EXPIRES`).
- Cookies:
  - `accessToken`: `httpOnly`, path `/`, mismo `maxAge` que el access token.
  - `refreshToken`: `httpOnly`, path `/api/auth`, mismo `maxAge` que el refresh.
  - `sessionExpiry`: legible por JS, para que el cliente sepa cuándo expira la sesión.
- En producción (`NODE_ENV=production` o `RENDER=true`) las cookies usan `secure: true` y `sameSite: 'none'`.
- `authenticate` prioriza `Authorization: Bearer`; si no existe, usa la cookie `accessToken`.
- Refresh:
  1. Toma el token de cookie o body.
  2. Calcula SHA-256 y consulta Redis; si no, MongoDB (`TokenBlacklist`).
  3. Verifica el JWT, relee al usuario y comprueba que esté activo.
  4. Invalida el token presentado y emite un par nuevo.
- Logout requiere access token; intenta invalidar el refresh y siempre limpia cookies. Si la invalidación falla, el controlador registra el error y responde éxito (R-19).
- El refresh token no se devuelve en el body del login; el body de refresh existe como fallback, pero el flujo oficial usa cookie.
- La rotación no es atómica: dos refresh concurrentes pueden pasar la comprobación antes de que el primero escriba la blacklist (R-08).

## 5. Autorización y scoping

- No hay multi-tenancy ni ownership por organización.
- `authorize(...roles)` compara `req.user.role`.
- `users` y `auditoria` exigen `admin` a nivel de router.
- `dashboard` y `profile` solo exigen autenticación.
- El frontend puede ocultar navegación, pero la decisión real está en el servidor.
- No se confía en roles enviados por el cliente; el rol viene del JWT y el refresh relee al usuario.

## 6. Modelos y decisiones de datos

- `User.cedula` y `User.email` son únicos.
- `cedula` se normaliza a mayúsculas y no está en el schema de actualización; el backend la descarta si el cliente la envía.
- `password` tiene `select: false`; el pre-save hook hashea con bcrypt 12 rondas.
- `debeCambiarPassword` es booleano y default `false`; no se acepta desde bodies de usuario. Las cuentas preexistentes no se migran automáticamente.
- `toJSON` elimina el password como segunda barrera.
- `DELETE /users/:id` es soft delete (`estado = 'inactivo'`); no borra documentos.
- Un admin no puede desactivarse a sí mismo por `DELETE`, pero sí puede hacerlo por `PUT` cambiando `estado` o `role` (R-09).
- `TokenBlacklist` expira en MongoDB a las 8 h fijas; Redis usa el TTL calculado desde la configuración. Si el refresh se configura a más de 8 h, el fallback Mongo pierde la revocación antes de tiempo (R-15).
- `Auditoria` guarda `fecha`, no `timestamp`; los índices compuestos cubren usuario, módulo, resultado y status.
- `fotoPerfil` es un string libre; el backend no valida que sea URL. El modo maqueta del frontend puede guardar un Data URL base64 (R-11).

## 7. Validación y saneamiento

- `validate(schema)` usa `safeParse`, reemplaza `req.body` por el dato saneado y pasa el `ZodError` al handler.
- Los schemas de usuarios normalizan mayúsculas/minúsculas y recortan espacios.
- La contraseña de creación exige mínimo 8, minúscula, mayúscula y número.
- `profile` permite actualizar nombre, apellido, email, teléfono, dirección y foto; el servicio aplica whitelist de campos.
- El cambio de contraseña exige `currentPassword`, valida fortaleza de `newPassword` y coincidencia con `confirmPassword`.
- `helmet`, `express-mongo-sanitize`, CORS con credenciales y límites de body están activos.
- `/users` valida query con Zod: `page` entero >= 1, `limit` entero de 1 a 100, y enums para `role`/`estado`; el resultado validado vive en `req.validatedQuery` (R-05).
- El filtro `usuario_id` de auditoría escapa caracteres de regex antes de buscar por nombre, email o cédula.

## 8. Auditoría y trazabilidad

- `auditMiddleware` se monta globalmente antes de las rutas.
- Solo audita `POST`, `PUT`, `PATCH`, `DELETE`.
- Usa el evento `finish` y captura el body de respuesta sin romper el flujo.
- Registra si hay usuario, si es ruta de auth o si hubo 401/403.
- Acciones: `CREAR`, `ACTUALIZAR`, `ELIMINAR`, `LOGIN`, `LOGOUT`, `ACCESO_DENEGADO`.
- Excluye `/auth/refresh` para no inflar la colección.
- Sanea claves sensibles (`password`, tokens, secretos) recursivamente antes de guardar.
- **Trampa:** `extractModule` toma el primer segmento después de `/api`; con `/api/v1/users` registra `V1`, no `USERS`, y con query string puede incluir `?…` (R-06).
- La escritura es fire-and-forget: `AuditoriaService.create` captura y loguea errores; no bloquea la respuesta.
- No hay TTL ni archivado; el volumen crece indefinidamente (R-10, antes H-06).

## 9. Seguridad operativa

- Rate limits: API general 200/15 min por IP; auth 10/15 min; cambio de contraseña 5/15 min; almacenamiento Redis si está disponible, memoria si no.
- En producción se activa `trust proxy` para que el rate limit vea la IP real detrás del proxy.
- CORS usa un único `FRONTEND_URL` y `credentials: true`.
- Redis es opcional; su caída no debe tumbar la API.
- `GET /api/health` comprueba MongoDB y Redis en paralelo, con timeout de 2 s; Redis es opcional (`disabled` si no está configurado, `degraded` si falla) y MongoDB caído responde 503.
- Puerto local por defecto: `PORT=5000`; `PORT` prevalece si el entorno lo inyecta.
- **Riesgo:** cookies `sameSite: 'none'` + fallback de access token por cookie, sin token CSRF (R-03).
- **Riesgo:** el access token se persiste en `localStorage` desde el frontend (R-01).
- **Riesgo:** los cambios de contraseña no revocan refresh tokens existentes (R-02).
- **R-04:** el seed exige contraseña fuerte y las cuentas nuevas fuerzan cambio; rotación de cuentas preexistentes queda `POR VERIFICAR`.

## 10. Convenciones de código

- ES Modules, comillas simples o dobles según el archivo; conservar el estilo existente.
- Un módulo nuevo debe replicar la estructura controller/service/repository/model/validation/routes y registrarse en `container.js`.
- Los errores esperados se lanzan como `AppError`; no se comparan strings de error en controllers.
- Los controllers solo orquestan; la lógica de negocio y las consultas viven en services/repositories.
- Los DTO son la frontera de salida; no devolver documentos Mongoose crudos.
- No introducir capas nuevas, dependencias ni cambios de contrato sin autorización.
- Fechas de documentación en ISO `YYYY-MM-DD`; enlaces relativos.

## 11. Comandos y variables de entorno

Comandos en `backend/`:

```bash
pnpm install
pnpm run seed
pnpm run dev
pnpm start
node --check src/modules/.../archivo.js
```

No hay `test`, `lint` ni `typecheck`.

Variables del backend (solo nombres; incluye las declaradas en `.env.example`): `PORT`, `NODE_ENV`, `MONGO_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES`, `JWT_REFRESH_EXPIRES`, `FRONTEND_URL`, `SEED_NOMBRE`, `SEED_APELLIDO`, `SEED_CEDULA`, `SEED_EMAIL`, `SEED_PASSWORD`, `REDIS_URL`, `REDIS_PASSWORD`, `CACHE_USER_SESSION_TTL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `RENDER`.

`CLOUDINARY_*` está declarada en `.env.example`, pero el backend no la consume; la carga de imágenes se resuelve en el frontend con `VITE_CLOUDINARY_*` o con el modo maqueta.

Nunca leer, imprimir ni commitear valores de `.env`. `request.http` está ignorado y puede contener credenciales locales.

## 12. Deudas y trampas conocidas

| ID | Trampa |
|---|---|
| R-01 | Access token persistido en `localStorage` |
| R-02 | Cambio/reset de contraseña no revoca refresh tokens |
| R-03 | CSRF posible por cookie + `sameSite: 'none'` |
| R-04 | Seed exige contraseña fuerte; las cuentas nuevas fuerzan cambio. Rotación preexistente: `POR VERIFICAR` |
| R-05 | Resuelto: query de `/users` validada por Zod y `limit` máximo 100 |
| R-06 | Auditoría registra `V1` en rutas versionadas |
| R-07 | Resuelto: errores operacionales, middleware, rate limit y 404 comparten envelope |
| R-08 | Rotación de refresh no atómica |
| R-09 | Auto-degradación/desactivación vía `PUT /users/:id` |
| R-10 | Auditoría con PII y sin retención |
| R-11 | Foto de perfil sin validación de URL/tamaño |
| R-12 | Sin tests, lint ni CI |
| R-13 | Resuelto: backend y proxy local usan 5000; `VITE_API_PROXY_TARGET` permite configurar el destino |
| R-18 | Readiness en `/api/health`: Mongo obligatorio y Redis opcional |
| R-14 | `request.http` local con credenciales de prueba |
| R-15 | TTL de blacklist Mongo fijo en 8 h |
| R-22 | Login revela cuenta desactivada antes de validar contraseña |

Detalle, impacto y remediación: [`documentacion/riesgos_pendientes.md`](./documentacion/riesgos_pendientes.md).

## 13. Checklist para añadir o modificar un endpoint

- [ ] Confirmar módulo, rol y contrato existente.
- [ ] Definir schema Zod de body/query cuando aplique.
- [ ] Registrar ruta con `authenticate` y `authorize` correctos.
- [ ] Implementar controller delgado, service y repository.
- [ ] Validar ownership/rol en el servidor, no en la UI.
- [ ] Devolver DTO y envelope consistente.
- [ ] Revisar efectos en auditoría (módulo, acción, sanitización).
- [ ] Actualizar `backend_api_guide.md` y `PROJECT_CONTEXT.md` si cambia el contrato.
- [ ] Registrar en `documentacion/implementado_backend.md`.
- [ ] Ejecutar `node --check` sobre los archivos tocados.
- [ ] Añadir o proponer prueba si se tocó auth, permisos o validación.

## 14. Preferencias del propietario (no negociables)

- No exponer secretos, tokens, contraseñas ni PII en código, logs o documentación.
- No desactivar validación, autorización, sanitización ni rate limiting para "probar".
- No cambiar contratos, roles, migraciones o dependencias sin consultar.
- Mantener el idioma español y los identificadores de dominio existentes.
- La documentación se corrige antes de cerrar; si el código y el documento discrepan, gana el código.
