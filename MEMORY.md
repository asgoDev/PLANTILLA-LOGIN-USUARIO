# MEMORY.md — Plantilla Login & Control de Usuarios

> Memoria inter-cambio. Actualizar al cerrar un cambio relevante.
> **Última actualización:** 2026-11-04 · Línea base documental (auditoría de solo lectura; sin cambios de código).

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

## Estado actual (2026-11-04)

- **Auth:** login por email/cédula, refresh con rotación y blacklist Redis/Mongo, logout, `/me` cacheado, cookies `httpOnly` y rate limits.
- **Usuarios:** CRUD admin, paginación/filtros, soft delete, cédula inmutable; `limit` sin máximo (R-05).
- **Dashboard:** providers por rol; solo `admin` implementado; otros roles reciben 404.
- **Auditoría:** middleware global de escritura, consulta admin con filtros y módulos; sin retención (R-10).
- **Perfil:** datos propios, foto (Cloudinary o maqueta), cambio de contraseña con verificación actual.
- **Frontend:** login, dashboard, usuarios, auditoría, perfil, temas CSS, modales globales y refresh automático.
- **API:** `/api/v1` explícito y `/api` como alias; `/api/health` sin versionar.
- **Verificación:** `pnpm build` de frontend y `node --check` de backend ejecutados en la línea base; sin suite de tests.

## Decisiones vigentes

- El código es la verdad; la documentación se corrige antes de cerrar.
- `req.user` contiene `{ id, role }`; la autorización real se aplica en el servidor.
- `User` usa soft delete; cédula/email únicos; cédula inmutable desde la API.
- El refresh token no se guarda en el frontend; viaja por cookie `httpOnly`.
- Los DTO usan `id`, no `_id`; las respuestas exitosas usan `{ success, message?, data, pagination? }`.
- Los errores operacionales usan `AppError`; middleware y 404 aún no siguen el envelope (R-07).
- Redis es opcional; su caída no debe tumbar la API.
- No se añaden roles, módulos ni dependencias sin aprobación.

## Riesgos y deudas conocidas

> Detalle, impacto y remediación: [`documentacion/riesgos_pendientes.md`](./documentacion/riesgos_pendientes.md).

**P1 (abiertos):**

- **R-01 (seguridad):** access token persistido en `localStorage`.
- **R-02 (seguridad):** cambio/reset de contraseña no revoca refresh tokens.
- **R-03 (seguridad):** cookies `sameSite: 'none'` + fallback de cookie sin CSRF.
- **R-04 (operación):** seed con password por defecto si faltan variables.

**P2 (abiertos):**

- Contrato/auditoría: R-05, R-06, R-07, R-09, R-15, R-22.
- Datos/seguridad: R-08, R-10, R-11, R-14.
- Calidad/operación: R-12, R-13.

**P3 (abiertos):** R-16 `sessionExpiry` viejo; R-17 enlace `/configuracion`; R-18 health sin dependencias; R-19 logout silencia fallo de blacklist; R-20 identidad duplicada `site.config`/`index.html`.

**Resuelto:** R-21 documentación desactualizada (2026-11-04).

## Próximos pasos recomendados

1. Remediar P1 en orden: R-01, R-02, R-03, R-04, con pruebas de sesión.
2. Remediar P2 de contrato/seguridad: R-05, R-06, R-07, R-08, R-09, R-15, R-22.
3. Añadir tests de auth/roles/validación y CI (R-12); unificar puerto de desarrollo (R-13).
4. Abordar P3 según impacto.

## Referencias

[`AGENTS.md`](./AGENTS.md) · [`.agents/rules/`](./.agents/rules/) · [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) · [`conocimiento_back.md`](./conocimiento_back.md) · [`conocimiento_front.md`](./conocimiento_front.md) · [`backend_api_guide.md`](./backend_api_guide.md) · [`documentacion/riesgos_pendientes.md`](./documentacion/riesgos_pendientes.md) · [`documentacion/implementado_backend.md`](./documentacion/implementado_backend.md) · [`documentacion/implementado_frontend.md`](./documentacion/implementado_frontend.md) · `documentacion/local/` (no versionado).
