# AGENTS.md — Plantilla Login & Control de Usuarios

> **Puerta de entrada obligatoria** para agentes y desarrolladores.
> **Regla de oro:** si el código y la documentación discrepan, la verdad es el código. La documentación se corrige antes de cerrar la tarea.
> **Última revisión:** 2026-11-05.
> Este archivo contiene reglas transversales e índice. El detalle operativo vive en `.agents/rules/`; el estado vive en `MEMORY.md`; el contrato vive en `backend_api_guide.md`.

---

## 1. Contexto del proyecto

Plantilla full-stack para autenticación JWT, RBAC, gestión de usuarios, auditoría y perfil. No es un producto cerrado: es una base reutilizable.

| Capa | Stack verificado |
|---|---|
| Backend | Node.js >= 18, ES Modules, Express 4, Mongoose 8, Zod 3, JWT, bcrypt, ioredis |
| Frontend | React 18, Vite 6, Tailwind 3, TanStack Query 5, Zustand 5, RHF 7 + Zod, axios |
| Base de datos | MongoDB vía Mongoose |
| Caché | Redis opcional (blacklist de refresh y cache de `/auth/me`) |
| Auth | Access token 15 min + refresh 8 h; cookies `httpOnly` y header `Authorization` |
| Gestor | pnpm 11; cada app tiene su lockfile; no hay workspace raíz |
| Tests / CI | No existen |

**Roles reales:** `admin`, `usuario`.

**Módulos backend:** `auth`, `users`, `dashboard`, `auditoria`, `profile`.
**Pantallas frontend:** Login, Dashboard, Usuarios, Auditoría, Perfil, NotFound.

---

## 2. Reglas transversales obligatorias

1. **Foco por ámbito y capa.** Un cambio toca un módulo y una capa (backend o frontend) a la vez. Si el impacto cruza módulos, aplica el mínimo y consulta. No rediseñes módulos completos sin orden explícita.
2. **Cero secretos.** **PROHIBIDO** leer, imprimir, copiar o documentar valores de `.env`, `backend/request.http` o credenciales reales. Solo se documentan nombres de variables y placeholders en `.env.example`. Nunca hardcodees tokens, contraseñas ni cadenas de conexión.
3. **Seguridad sobre facilidad.** **PROHIBIDO** desactivar `helmet`, CORS con credenciales, `express-mongo-sanitize`, rate limiting, validación Zod, `authenticate` o `authorize` para "probar". La seguridad se mantiene aunque cueste más pasos.
4. **Alerta temprana.** Notifica de inmediato riesgos de seguridad, integridad o contrato con archivo, impacto y recomendación. Los P0/P1 se dicen también en la respuesta, no solo en la documentación.
5. **Concisión en el chat.** No repitas lo que ya está en `implementado_*.md` o `MEMORY.md`. Responde con rutas relativas y enlaces; remite al documento.
6. **Propuesta de commit, no ejecución.** Al cerrar, presenta un commit en español con estándar semántico (`feat`, `fix`, `refactor`, `docs`, `chore`, `test`, `perf`). **PROHIBIDO ejecutarlo** salvo instrucción explícita.
7. **Tasklist real.** Usa checkboxes y actualízalos al terminar cada tarea. No marques como hecho lo que no está verificado.
8. **Sincronización documental obligatoria.** Cambio de API: `backend_api_guide.md` + `PROJECT_CONTEXT.md` + `implementado_backend.md`. Cambio frontend: `implementado_frontend.md` + `PROJECT_CONTEXT.md` si cambia flujo. Cierre: `MEMORY.md` y `conocimiento_*.md` si la decisión es durable. Protocolo: `regla_documentacion.md`.
9. **Preservación de contratos y arquitectura.** **PROHIBIDO** cambiar sin autorización rutas, campos, DTOs, roles, códigos de error, semántica de borrado, versionado o estructura de módulos. Mantén `Route -> authenticate/authorize -> validate -> Controller -> Service -> Repository -> Model -> DTO`. No añadas capas, dependencias ni servicios externos sin justificar y pedir aprobación.
10. **Verificación antes de cerrar.** Backend: `node --check` sobre cada archivo tocado. Frontend: `pnpm build` en `frontend/`. No hay suite de tests: si tocas auth, permisos, validación o datos, añade o propone una prueba y registra la evidencia. **PROHIBIDO** cerrar con "debería funcionar".
11. **Idioma y estilo.** UI, mensajes, documentación y commits en español. Conserva identificadores de dominio en español. Respeta comillas, punto y coma, indentación y JSDoc del archivo; no reformatees archivos completos.
12. **Respeto por el trabajo existente.** Revisa `git status` antes de editar. No sobrescribas cambios ajenos ni borres archivos sin buscar consumidores. Trata archivos no reconocidos como trabajo del usuario.
13. **Consultas al usuario.** Consulta antes de cambios de contrato, migraciones, nuevas dependencias, refactors amplios, cambios de roles/permisos, acciones destructivas o excepciones de seguridad. Una excepción de seguridad requiere autorización explícita y registro en `MEMORY.md` con fecha, motivo y alcance.

---

## 3. Invariantes de dominio y seguridad

### 3.1 Matriz de roles

| Capacidad | `admin` | `usuario` |
|---|---|---|
| Auth (`login`, `refresh`, `logout`, `me`) | Sí | Sí |
| CRUD de usuarios | Sí | No (403) |
| Dashboard | Métricas admin | Endpoint autenticado, pero sin provider: 404 `DASHBOARD_ROLE_NOT_CONFIGURED` |
| Auditoría | Lectura | No (403) |
| Perfil propio / contraseña | Sí | Sí |

No hay multi-tenancy ni scoping por organización/propietario. No inventes roles ni filtros de tenant.

### 3.2 Autorización

- La decisión real está en el servidor: `authenticate` + `authorize(...roles)`.
- Ocultar un botón o una ruta en el frontend no es seguridad.
- Usa `403` para acceso denegado y `404` para recurso inexistente.
- No confíes en `role` enviado por el body; se lee del JWT.
- Revisa los riesgos R-03 (CSRF) y R-09 (auto-gestión de admin); R-07 ya usa el envelope central.

### 3.3 Datos y borrado

- `User` usa soft delete (`estado = 'inactivo'`); no hay borrado físico de usuarios.
- `cedula` y `email` son únicos; `cedula` es inmutable desde la API de actualización.
- `password` usa `select: false` y bcrypt 12 rondas.
- `Auditoria` no tiene retención/TTL (R-10); no añadas PII innecesaria.
- No construyas regex con entrada del usuario sin escapar; el filtro de auditoría ya lo hace.

### 3.4 Autenticación y sesión

- JWT: payload `{ id, role, pwdChange }`; access 15 min, refresh 8 h (configurables por env). `pwdChange` refleja `User.debeCambiarPassword`.
- El admin del seed y todo usuario recién creado debe cambiar su contraseña al primer login. Mientras `pwdChange` sea verdadero, el servidor solo permite `GET /auth/me`, `POST /auth/logout` y `PUT /profile/password`; las cuentas existentes no se migran automáticamente.
- Refresh en cookie `httpOnly` path `/api/auth`; el login no lo devuelve en el body.
- La rotación invalida el token presentado en Redis y MongoDB.
- `auth/me` se cachea 300 s por defecto.
- **Deudas vigentes:** access token en `localStorage` (R-01), cambio de contraseña sin revocar refresh (R-02), rotación no atómica (R-08), TTL Mongo fijo (R-15).

### 3.5 Validación y errores

- Zod valida el body en la ruta con `validate(schema)`; el service recibe datos saneados.
- Los errores operacionales usan `AppError(message, statusCode, code)` y el `errorHandler` central.
- Los DTO normalizan `_id` a `id`; no devuelvas documentos Mongoose crudos.
- Middleware, rate limit y 404 usan `{ success:false, message, code? }` mediante `AppError`/`errorHandler` (R-07 resuelto).
- `GET /users` valida su query con Zod: `page >= 1`, `limit` 1–100, `role` y `estado` enum (R-05 resuelto).
- La validación del frontend es UX, no una garantía de seguridad.

### 3.6 Auditoría

- El middleware global audita `POST`, `PUT`, `PATCH` y `DELETE`; no lo desactives.
- Sanea claves sensibles recursivamente; nunca guardes contraseñas o tokens.
- Excluye `/auth/refresh`.
- **Deuda:** en `/api/v1/...` el módulo se registra como `V1`, y con query string puede incluirlo (R-06).
- La escritura es fire-and-forget; un fallo de auditoría no debe tumbar la operación.

---

## 4. Índice de documentos: qué leer y cuándo

| Documento | Cuándo leerlo | Contenido |
|---|---|---|
| [`MEMORY.md`](./MEMORY.md) | **Al inicio de cada sesión** y al cerrar un cambio | Estado actual, decisiones vigentes, riesgos y próximos pasos |
| [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) | Para entender el sistema completo o preparar un cambio | Arquitectura, módulos, datos, flujos y rutas |
| [`conocimiento_back.md`](./conocimiento_back.md) | Antes de tocar backend, auth, datos o auditoría | Decisiones durables y trampas del backend |
| [`conocimiento_front.md`](./conocimiento_front.md) | Antes de tocar frontend, auth, queries o UI | Decisiones durables y convenciones del frontend |
| [`backend_api_guide.md`](./backend_api_guide.md) | Para integrar, consumir o documentar endpoints | Contrato HTTP exacto, DTOs, errores y versionado |
| [`.agents/rules/regla_backend.md`](./.agents/rules/regla_backend.md) | **Obligatorio** en cambios de backend | Checklist, arquitectura, seguridad y prohibiciones |
| [`.agents/rules/regla_frontend.md`](./.agents/rules/regla_frontend.md) | **Obligatorio** en cambios de frontend | Checklist, query keys, UI, seguridad y prohibiciones |
| [`.agents/rules/regla_documentacion.md`](./.agents/rules/regla_documentacion.md) | Antes de cerrar cualquier tarea | Protocolo documental, registro y commit |
| [`documentacion/riesgos_pendientes.md`](./documentacion/riesgos_pendientes.md) | Al planificar o tocar auth, datos o contrato | Riesgos P0-P3, impacto, remediación y plan |
| [`documentacion/implementado_backend.md`](./documentacion/implementado_backend.md) | Para consultar historial backend | Registro cronológico append-only |
| [`documentacion/implementado_frontend.md`](./documentacion/implementado_frontend.md) | Para consultar historial frontend | Registro cronológico append-only |
| `documentacion/local/` | Para planes y notas de trabajo | No versionado; no es fuente canónica |
| [`README.md`](./README.md) | Para instalación y onboarding humano | Stack, arranque, scripts e índice |

> Punteros de herramientas: `CLAUDE.md`, `GEMINI.md` y `.cursor/rules/` solo enlazan a este archivo; no mantienen copias de reglas.

---

## 5. Flujo de trabajo obligatorio

### 5.1 Pre-vuelo

- [ ] Leer `AGENTS.md`, `MEMORY.md` y la regla del ámbito.
- [ ] Revisar `git status` y el árbol de trabajo.
- [ ] Identificar módulo, capa, ruta, rol y contrato afectados.
- [ ] Revisar riesgos abiertos relacionados.
- [ ] Revisar el contrato real en `backend_api_guide.md`.
- [ ] Crear tasklist con checkboxes y definir verificación.

### 5.2 Implementación

- [ ] Aplicar el cambio mínimo.
- [ ] Mantener validación, autorización, DTOs y envelope.
- [ ] No introducir secretos, dependencias ni capas nuevas.
- [ ] Actualizar el tasklist tras cada tarea.
- [ ] Si el impacto se amplía, detenerse y consultar.

### 5.3 Post-vuelo

- [ ] Backend: `node --check` sobre archivos tocados.
- [ ] Frontend: `pnpm build` en `frontend/`.
- [ ] Buscar regresiones con `grep` (campos, imports, rutas, query keys).
- [ ] Actualizar `backend_api_guide.md` / `PROJECT_CONTEXT.md` si aplica.
- [ ] Registrar en `documentacion/implementado_*.md`.
- [ ] Actualizar `MEMORY.md` y `conocimiento_*.md` si aplica.
- [ ] Registrar o resolver el riesgo con ID y evidencia.
- [ ] Presentar propuesta de commit en español.
- [ ] Responder de forma concisa con enlaces.

---

## 6. Criterio de conflicto y excepciones

1. Instrucción explícita del usuario.
2. Regla específica del ámbito (`.agents/rules/`).
3. Este archivo.
4. Código existente como referencia de estilo y contrato.

Una excepción a una regla de seguridad **no** se aplica por conveniencia: requiere autorización explícita del usuario y registro en `MEMORY.md` con fecha, motivo y alcance. Nunca se autoriza exponer secretos, contraseñas o tokens.

---

## 7. Checklist rápido de cierre

- [ ] ¿El cambio se limitó al módulo y la capa acordados?
- [ ] ¿Se respetaron roles, autorización y ausencia de multi-tenancy?
- [ ] ¿Se validó con Zod en backend y se mantuvo la validación frontend?
- [ ] ¿Se evitó exponer secretos, tokens, contraseñas o PII?
- [ ] ¿Se ejecutó `node --check` o `pnpm build` según la capa?
- [ ] ¿Se actualizaron los documentos obligatorios?
- [ ] ¿Se registró el riesgo con ID si apareció uno nuevo?
- [ ] ¿Se presentó la propuesta de commit sin ejecutarla?
- [ ] ¿Se comunicaron los riesgos de seguridad detectados?

---

## 8. Límites de tamaño

| Archivo | Límite aproximado |
|---|---|
| `AGENTS.md` | 250 líneas |
| `MEMORY.md` | 100 líneas |
| `PROJECT_CONTEXT.md` | 250 líneas |
| `conocimiento_back.md` / `conocimiento_front.md` | 400 líneas cada uno |
| `regla_*.md` | 200 líneas cada uno |
| `README.md` | 200 líneas |

Si un documento excede el límite, mueve detalle a `implementado_*.md` o `conocimiento_*.md`; no recortes reglas.
