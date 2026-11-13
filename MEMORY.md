# MEMORY.md — Plantilla Login & Control de Usuarios

> Memoria inter-cambio. Actualizar al cerrar un cambio relevante.
> **Última actualización:** 2026-11-05 · Remediación R-04, R-05, R-07, R-13, R-16 y R-18.

---

## Identidad

Plantilla full-stack para autenticación JWT, RBAC, gestión de usuarios, auditoría y perfil.
Backend: Node.js ESM + Express 4 + Mongoose 8 + Zod 3; frontend: React 18 + Vite 6 + Tailwind 3 + TanStack Query 5 + Zustand 5.
MongoDB; Redis opcional. pnpm por aplicación, sin workspace raíz. No hay tests ni CI.

## Roles y alcance

| Rol | Alcance |
|---|---|
| `admin` | Global: usuarios, dashboard, auditoría y perfil propio |
| `usuario` | Auth y perfil propio; sin usuarios ni auditoría; dashboard sin provider (404) |

No hay multi-tenancy ni scoping por organización.

## Estado actual (2026-11-05)

- **Auth:** login por email/cédula, refresh con rotación y blacklist Redis/Mongo, logout, `/me` cacheado, cookies `httpOnly` y rate limits.
- **Usuarios:** CRUD admin, paginación/filtros Zod (`limit` 1–100), soft delete, cédula inmutable; usuarios nuevos fuerzan cambio de contraseña.
- **Dashboard:** providers por rol; solo `admin` implementado; otros roles reciben 404.
- **Auditoría:** middleware global de escritura, consulta admin con filtros y módulos; sin retención (R-10).
- **Perfil:** datos propios, foto (Cloudinary o maqueta), cambio de contraseña con verificación actual.
- **Frontend:** login, dashboard, usuarios, auditoría, perfil, cambio obligatorio de contraseña, temas CSS, modales globales y refresh automático.
- **API:** `/api/v1` explícito y `/api` como alias; `/api/health` sin versionar.
- **Verificación:** build frontend y `node --check` backend correctos; verificaciones aisladas para auth, query, errores y health; sin suite de tests.

## Decisiones vigentes

- El código es la verdad; la documentación se corrige antes de cerrar.
- `req.user` contiene claims JWT `{ id, role, pwdChange, iat, exp }`; la autorización real se aplica en el servidor.
- `User` usa soft delete; cédula/email únicos; cédula inmutable desde la API.
- El refresh token no se guarda en el frontend; viaja por cookie `httpOnly`.
- Los DTO usan `id`, no `_id`; las respuestas exitosas usan `{ success, message?, data, pagination? }`.
- Los errores operacionales, middleware, rate limit y 404 usan el envelope mediante `AppError` (R-07 resuelto).
- `/api/health` consulta MongoDB y Redis; puerto local por defecto 5000 y proxy configurable con `VITE_API_PROXY_TARGET`.
- Redis es opcional; su caída no debe tumbar la API.
- Excepción autorizada R-04 (2026-11-05): el seed compara defaults públicos anteriores solo para rechazarlos; no los acepta, usa ni imprime como credenciales.
- No se añaden roles, módulos ni dependencias sin aprobación.

## Riesgos y deudas conocidas

> Detalle, impacto y remediación: [`documentacion/riesgos_pendientes.md`](./documentacion/riesgos_pendientes.md).

**P1 (abiertos):**

- **R-01 (seguridad):** access token persistido en `localStorage`.
- **R-02 (seguridad):** cambio/reset de contraseña no revoca refresh tokens.
- **R-03 (seguridad):** cookies `sameSite: 'none'` + fallback de cookie sin CSRF.

**P2 (abiertos):**

- Contrato/auditoría: R-06, R-09, R-15, R-22.
- Datos/seguridad: R-08, R-10, R-11, R-14.
- Calidad/operación: R-12.

**P3 (abiertos):** R-17 enlace `/configuracion`; R-19 logout silencia fallo de blacklist; R-20 identidad duplicada `site.config`/`index.html`.

**Resueltos:** R-04, R-05, R-07, R-13, R-16 y R-18 (2026-11-05); R-21 documentación (2026-11-04).
**Pendiente operativo:** rotar manualmente cuentas de admin preexistentes si usaron una contraseña de seed conocida; no se migraron cuentas existentes (R-04, `POR VERIFICAR`).

## Próximos pasos recomendados

1. Abordar R-01, R-02 y R-03 con pruebas de sesión.
2. Remediar los P2 abiertos: R-06, R-08, R-09, R-10, R-11, R-12, R-14, R-15 y R-22.
3. Rotar y verificar administradores preexistentes según el estado de despliegue (R-04, `POR VERIFICAR`).
4. Abordar R-17, R-19 y R-20 según impacto.

## Referencias

[`AGENTS.md`](./AGENTS.md) · [`.agents/rules/`](./.agents/rules/) · [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) · [`conocimiento_back.md`](./conocimiento_back.md) · [`conocimiento_front.md`](./conocimiento_front.md) · [`backend_api_guide.md`](./backend_api_guide.md) · [`documentacion/riesgos_pendientes.md`](./documentacion/riesgos_pendientes.md) · [`documentacion/implementado_backend.md`](./documentacion/implementado_backend.md) · [`documentacion/implementado_frontend.md`](./documentacion/implementado_frontend.md) · `documentacion/local/` (no versionado).
