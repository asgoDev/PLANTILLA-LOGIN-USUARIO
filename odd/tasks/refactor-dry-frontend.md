# Refactor estructural del frontend (DRY)

> Objetivo: reutilizar lo que hoy está copiado y corregir la guarda de rol que rompe las rules-of-hooks, sin cambiar el comportamiento observable.
> Estado: plan aprobado, ejecución en curso. Rama: `refactor/dry-frontend`, creada desde `main` en `ed55580`.
> Base del análisis: exploración read-only de `frontend/src` con `path:line`; los conteos son de esa medición, no estimaciones.

## Specs

### S1 — Guarda de rol centralizada (y corrección de hooks)

Hoy tres páginas repiten la misma guarda **antes** de sus hooks: `UsersPage.jsx:40-43`, `UserFormPage.jsx:64-67`, `AuditoriaPage.jsx:55-58`. Verificado en `AuditoriaPage.jsx`: el `return` está en `:55-58` y los `useState` en `:60-66` y `useAuditoriaLogs` en `:77`, así que se violan las rules-of-hooks y `toast.error` corre durante el render.

Requisito: la guarda vive en un componente de ruta que envuelve las rutas de admin en `App.jsx`. Comportamiento observable idéntico: **mismo toast** (`'No tiene permisos para acceder a esta sección.'`) y **mismo redirect** (`to="/"`, `replace`). Las páginas dejan de tener la guarda y dejan de montarse para un no-admin. La lista de roles de `Sidebar.jsx` y la del guard deben salir de una sola fuente.

### S2 — `SelectField` y estilos de `select` compartidos

La cadena `w-full bg-surface-container-low border border-outline-variant/40 rounded-lg pl-10 pr-4 py-2 text-body-sm font-montserrat focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all appearance-none cursor-pointer` aparece idéntica 3 veces (`AuditoriaPage.jsx:245`, `UsersPage.jsx:261,283`) y casi idéntica 3 más (`AuditoriaPage.jsx:247,411`, `UsersPage.jsx:246`). Requisito: un componente de `select` reutilizable (o una constante de estilos + wrapper) que absorba esas 6 apariciones, replicando **exactamente** las clases actuales de cada variante. No se toca el comportamiento ni el `register` de RHF.

### S3 — Primitivas de UI faltantes

Seis patrones se dibujan a mano y deben pasar a `components/ui`: `SectionHeader` (7 usos), `Card` (~17), `Badge` (8 en 3 archivos), `EmptyState` (4), `TableHeaderRow` (2 tablas, 12 `<th>`), `Spinner` (5). Requisito: cada primitiva replica las clases actuales; ninguna introduce cambios visuales.

### S4 — `utils/formato.js`

`formatFecha`/`formatFechaHora`/`formatDate`/`calculateAge` están duplicados en 6 sitios de 4 archivos (`UserDetailModal.jsx:35`, `AuditoriaPage.jsx:139,226`, `AuditoriaDetailModal.jsx:64`, `ProfilePage.jsx:258,271`). Requisito: un módulo único. **Restricción dura**: `AuditoriaPage.jsx:139` alimenta la exportación CSV con su propio `toLocaleString`; unificarlo cambiaría el CSV, así que ese uso se preserva tal cual o se documenta explícitamente el cambio.

### S5 — `extraerMensajeDeError`

El patrón `err.response?.data?.message || …` + `toast.error` se repite 6 veces (`UsersPage.jsx:109,149,174`, `UserFormPage.jsx:154`, `ProfilePage.jsx:237`, `ChangePasswordPage.jsx:33`). Requisito: un helper único con el mismo mensaje de respaldo que hoy usa cada sitio.

### S6 — Lo que NO se extrae

Decisión del análisis, aprobada: no se crea una tabla genérica (2 tablas con columnas distintas), ni `<Pagination>` (2 usos con textos distintos), ni se unifican los `renderXxxBadge` de usuarios y auditoría en un `<Badge>` con mapa de variantes (los conjuntos de semántica no comparten nombres).

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
|---|---|---|---|---|
| T1 | `RequireRole` en `App.jsx`, fuera las 3 guardas, roles desde una sola fuente | S1 | worker | hecho, sin commitear |
| T2 | `SelectField` que absorbe las 6 apariciones de la cadena de `select` | S2 | worker | hecho, 5 de 6 (los otros eran `input`) |
| T3 | 6 primitivas en `components/ui` y sus usos migrados | S3 | worker | hecho, 11+13 sitios con paridad probada |
| T4 | `utils/formato.js` con la restricción del CSV | S4 | worker | hecho, 5 helpers, CSV intacto |
| T5 | `extraerMensajeDeError` en los 6 sitios | S5 | worker | hecho |

Orden: T1 primero porque corrige un defecto de corrección, no de estilo. El resto en el orden del impacto medido. Cada tarea con `pnpm build` en verde antes de darla por hecha.

## Verificación

- `pnpm build` en `frontend/` por tarea.
- Greps de cierre por tarea: sin la guarda duplicada (T1), sin la cadena de `select` inline (T2), sin los helpers de fecha locales (T4), sin el patrón de error inline (T5).
- La verificación visual de los ocho temas sigue pendiente y es del humano; ninguna tarea de este documento puede declararla.

## Log

**L1 (solicitud original, verbatim):**

> deja anotado esos hallazgos, quiero que ahora hagas un analisisestructural del frontend, verificar que conponedse repiten y cuales se pueden reutilzar. verifica q la ui está correctamente separada apicandel principio DRY.

**L2 (aprobación, verbatim):**

> aprobado el plan propuesto. procede

**L4 (ejecución, 2026-12-04):** T1–T5 implementadas en la rama `refactor/dry-frontend`, sin commitear. `pnpm build` exit 0 (278 módulos) y el árbol quedó con **129 altas y 218 bajas** en 9 archivos más los nuevos (`RequireRole.jsx`, `SelectField.jsx`, `Card.jsx`, `SectionHeader.jsx`, `TableHeaderRow.jsx`, `Badge.jsx`, `EmptyState.jsx`, `Spinner.jsx`, `utils/formato.js`, `utils/errores.js`).

**L5 (corrección de la medición del plan):** de las 6 «apariciones» de la cadena de `select`, **3 eran `<input>`** (`AuditoriaPage.jsx:247` y `:411` con `pr-3`/`pr-8`, y `UsersPage.jsx:246`, que es el buscador). Sólo 5 eran `select` reales: se migraron esas y se descartó la variante `sinAparencia` que quedaba sin llamador. Lección para futuras mediciones: un grep de `className` no distingue el tag que lo lleva.

**L6 (decisión sobre RDD):** `gentle_review assess` no pudo correr porque hay archivos nuevos sin trackear y el proveedor exige declararlos explícitamente; no se inició revisión nativa. Queda pendiente si el humano la quiere.
