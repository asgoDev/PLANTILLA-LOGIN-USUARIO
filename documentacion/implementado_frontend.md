# Implementado — Frontend

> Registro cronológico append-only. La verdad es el código; este archivo resume la evidencia.
> No borrar entradas anteriores. Fechas ISO.

---

## 2026-11-04 — Línea base documental (Frontend)

- **Objetivo:** reconocer el frontend real y crear la gobernanza documental sin modificar código de aplicación.
- **Archivos revisados:** `frontend/src/App.jsx`, `main.jsx`, `components/`, `config/site.config.js`, `hooks/`, `lib/queryClient.js`, `pages/`, `services/`, `stores/`, `validations/`, `vite.config.js`, `index.html`, `package.json`, `.env.example`.
- **Cambios:** ninguno en código de aplicación. Se crearon/actualizaron documentos de gobernanza y se añadió el índice documental al README.
- **Verificación:** `pnpm build` en `frontend/` -> OK (258 módulos; bundle principal 452.27 kB, gzip 135.03 kB). Vite emitió un warning no bloqueante por `authStore` importado de forma dinámica y estática. No existe suite de tests ni lint.
- **Riesgos / deudas:** R-01, R-03, R-07, R-11, R-13, R-16, R-17, R-20 abiertos; R-21 (documentación) resuelto. Detalle en [`riesgos_pendientes.md`](./riesgos_pendientes.md).

---

## 2026-11-05 — Cambio obligatorio y sesión (Frontend)

- **Objetivo:** completar el flujo de primer cambio de contraseña y remediar R-13 y R-16.
- **Archivos:** `App.jsx`, `ProtectedRoute.jsx`, `LoginPage.jsx`, `ChangePasswordPage.jsx`, `services/api.js`, `vite.config.js`, `.env.example` y documentación frontend/global.
- **Cambios:** nueva pantalla `/cambiar-password`, redirección al autenticar cuentas marcadas y respaldo ante `403 PASSWORD_CHANGE_REQUIRED`; logout tras el cambio; expiración consultada desde el store en cada intervalo; proxy configurable con default local 5000.
- **Verificación:** `pnpm build` -> OK (259 módulos). Avisos no bloqueantes: `authStore` import dinámico y estático, y base Browserslist desactualizada. No se ejecutó flujo de login en navegador con MongoDB.
- **Riesgos / deudas:** R-16 resuelto; R-13 resuelto conjuntamente con backend; R-04 queda resuelto en código con rotación de cuentas preexistentes `POR VERIFICAR`; R-01 y R-02 continúan abiertos.

---

## Antecedentes (git log, sin reconstruir detalle)

| Fecha | Commit | Tema |
|---|---|---|
| 2026-08-21 | `bd1d8e1` | Cambio de contraseña básico |
| 2026-08-21 | `63863c0` | Módulo Perfil |
| 2026-08-21 | `56a762b` | Providers de dashboard por rol |
| 2026-08-20 | `fb096ef` | Rollback de `site.config` por FOUC |
| 2026-08-19 | `319077a` | Router modularizado y versionado de API |

> El historial anterior a esta línea base vive en `git log`; no se reconstruyen fechas ni alcances no verificados.

---

## Plantilla para nuevas entradas

```markdown
## YYYY-MM-DD — <Pantalla/Módulo> (Frontend)

- **Objetivo:** ...
- **Archivos:** ...
- **Cambios:** ...
- **Verificación:** comando y resultado.
- **Riesgos / deudas:** IDs o "ninguno".
```
