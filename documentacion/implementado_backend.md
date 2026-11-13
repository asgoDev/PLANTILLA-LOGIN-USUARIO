# Implementado — Backend

> Registro cronológico append-only. La verdad es el código; este archivo resume la evidencia.
> No borrar entradas anteriores. Fechas ISO.

---

## 2026-11-04 — Línea base documental (Backend)

- **Objetivo:** reconocer el backend real y crear la gobernanza documental sin modificar código de aplicación.
- **Archivos revisados:** `backend/src/server.js`, `container.js`, `routes/`, `modules/{auth,users,dashboard,auditoria,profile}/`, `shared/{dtos,errors,middleware}/`, `infrastructure/`, `scripts/seed.js`, `package.json`, `.env.example`.
- **Cambios:** ninguno en código de aplicación. Se crearon/actualizaron documentos de gobernanza y se corrigió `backend_api_guide.md`.
- **Verificación:** `node --check` sobre 45 archivos JS de `backend/src` y `backend/scripts` -> OK. No existe suite de tests ni lint.
- **Riesgos / deudas:** R-01 a R-15 y R-22 abiertos; R-21 (documentación) resuelto. Detalle en [`riesgos_pendientes.md`](./riesgos_pendientes.md).

---

## 2026-11-05 — Auth, usuarios, errores, health y operación (Backend)

- **Objetivo:** remediar R-04, R-05, R-07, R-13 y R-18.
- **Archivos:** seed, auth, profile, users, middleware compartido, router/API, server, ejemplos de entorno, README y documentación de contrato/contexto.
- **Cambios:** `SEED_PASSWORD` obligatoria y validada; cuentas nuevas requieren cambio de contraseña con bloqueo backend; query de usuarios validada por Zod; errores uniformes con `AppError`; `/api/health` comprueba MongoDB/Redis; puerto local por defecto 5000 y proxy Vite configurable.
- **Verificación:** `node --check` en todos los archivos JS backend modificados; pruebas aisladas de Zod, seed sin contraseña y default conocido (dotenv aislado de `.env` real), claims login/refresh y gate de cambio; pruebas HTTP sintéticas de health Mongo/Redis y errores 401/403/404/429. No se conectó a MongoDB/Redis reales.
- **Riesgos / deudas:** R-04, R-05, R-07, R-13 y R-18 resueltos en código; las cuentas preexistentes no se migraron y su rotación queda `POR VERIFICAR`. R-02 continúa abierto.

---

## Antecedentes (git log, sin reconstruir detalle)

| Fecha | Commit | Tema |
|---|---|---|
| 2026-08-21 | `bd1d8e1` | Cambio de contraseña básico |
| 2026-08-21 | `63863c0` | Módulo Perfil |
| 2026-08-21 | `56a762b` | Providers de dashboard por rol |
| 2026-08-19 | `319077a` | Router modularizado y versionado híbrido de API |
| 2026-08-19 | `b5d9fe0` | Redis: blacklist y cache de `auth/me` |

> El historial anterior a esta línea base vive en `git log`; no se reconstruyen fechas ni alcances no verificados.

---

## Plantilla para nuevas entradas

```markdown
## YYYY-MM-DD — <Módulo> (Backend)

- **Objetivo:** ...
- **Archivos:** ...
- **Cambios:** ...
- **Verificación:** comando y resultado.
- **Riesgos / deudas:** IDs o "ninguno".
```
