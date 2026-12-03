# Migración a Tailwind 4

> Objetivo: pasar de `tailwindcss@3.4.17` a la versión actual sin cambiar la identidad visual de los ocho temas.
> Estado: planificado, sin ejecutar. Rama prevista: una propia, por fase; no se mezcla con otras unidades.
> Base de la medición: `frontend/` en `c920944` (branch `fix/temas-y-limpieza`). Todo dato de aquí se midió leyendo el código, no la documentación.

## Specs

### S1 — Punto de partida medido

- `tailwindcss@3.4.17` como devDependency; `postcss.config.js` solo con `tailwindcss` + `autoprefixer`; `vite.config.js` sin plugin de Tailwind.
- `tailwind.config.js`: `content` con dos globs, `darkMode:'class'`, `plugins:[]`, sin `safelist` ni `theme()`.
- **47 colores** generados por el helper JS `withOpacity()` (`tailwind.config.js:3-14`, lista en `:19-68`) → `rgb(var(--color-x) / <alpha>)`.
- Además: `borderRadius` custom (`:69-75`), 9 `spacing` (`:76-86`), 11 `fontFamily` (`:87-99`), 10 `fontSize` (`:100-124`).
- `index.css`: 826 líneas, tres directivas `@tailwind`, **352 declaraciones `--color-*`** repartidas en ocho bloques de tema, keyframes propios (`:769`, `:774`) y cuatro reglas específicas de matrix (`:672`, `:676`, `:682`, `:688`).
- Superficie: 59 archivos, 6.676 líneas, **620 `className=` en 29 archivos**.
- Ya en forma: **0** `@apply`, **0** `theme()`, **0** utilidades de opacidad (`bg-opacity-*` y familia), **0** `flex-grow-*`, **0** `ring` desnudo.

### S2 — Renombres obligatorios (no existen en v3)

| Patrón | Usos | En v4 |
|---|---|---|
| `outline-none` | 12 | `outline-hidden` |
| escala de sombras (`shadow-sm/md/lg/xl/2xl`) | 29 | corrida un paso (`shadow-xs`…) |
| `backdrop-blur-sm` | 8 | `backdrop-blur-xs` |
| `flex-shrink-0` | 6 | `shrink-0` |
| `bg-gradient-to-*` | 2 | `bg-linear-to-*` |
| `rounded` desnudo | 1 | `rounded-sm` |

`outline-none` ya funciona distinto en v3 (accesibilidad), así que el renombre es también una corrección.

### S3 — Cambios de comportamiento que exigen revisión visual

- `space-y-*`: **44 usos en 17 archivos**. v4 cambia el selector interno a `> :not(:last-child)` con `margin-bottom`.
- `divide-y`: **2 usos**. Mismo caso.
- Bordes sin color explícito: **4** (`Input.jsx:40`, `UserFormPage.jsx:315,389,448`). El default pasa de `gray-200` a `currentColor`.
- Valores arbitrarios: **23** activos en 22 líneas. Compatibles, pero hay que confirmarlos uno por uno si algo se ve raro.

### S4 — Deuda previa que hay que limpiar antes

- Clases muertas en v3: `text-title-*` / `text-label-xs` / `font-title-lg` (**9** usos en `UserDetailModal.jsx:51`, `ProfilePage.jsx:374,712,806`, `DashboardUnavailable.jsx:17`) y `animate-fade-in` / `animate-scale-in` (**3** en `ProfilePage.jsx:711,781,783`). No existen en la config: hoy no hacen nada.
- Selectores estructurales frágiles: `index.css:682` (`main>div>div>div:first-child.rounded-xl`) y `:688` (`main div:has(~form)`). Cualquier cambio de markup los rompe, y v4 mueve selectores.

### S5 — El bloqueo real no es la versión

`withOpacity()` es una **color-función JS**: no se puede volcar a variables CSS, y `@theme` de v4 exige que los tokens sean CSS. Mientras exista, la migración no puede ser CSS-first.

Además, `--color-primary` ya es literalmente el namespace `@theme` de v4: si no se renombra o se envuelve, hay auto-referencia.

### S6 — Las dos rutas y la elegida

- **(a) CSS-first**: `@import "tailwindcss"` + `@theme` + `@tailwindcss/vite`. Es la ruta oficial y la que encaja: los valores ya viven como variables CSS.
- **(b) Compatibilidad**: `@config "./tailwind.config.js"` + `@tailwindcss/postcss`. `@config` no soporta `safelist`/`corePlugins` y **no está verificado** que acepte color-funciones JS como `withOpacity`.

**Elegida: (a)**, después de hacer S5 en v3 (Fase 1). Sin esa preparación, (a) obliga a reescribir los 47 colores y los 8 temas al mismo tiempo.

### S7 — Alcance y forma

- ~**30-33 archivos** tocados, ~**420 líneas** cambiadas.
- **Todo o nada** a nivel de build: los nombres de S2 no existen en v3, así que no hay estado intermedio compilable.
- Sin dependencias nuevas más allá de `tailwindcss@4` y `@tailwindcss/vite`; se retiran `postcss` y `autoprefixer` si Vite los absorbe.

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
|---|---|---|---|---|
| T1 | **Fase 0 — preparación sin cambio visual**: borrar las 12 clases muertas, fijar color a los 4 bordes, `flex-shrink-0`→`shrink-0` (6), y reemplazar los dos selectores frágiles de matrix por clases explícitas | S4, S2 | inline, rama propia | pendiente |
| T2 | **Fase 1 — sacar `withOpacity()`**: los 47 colores pasan a `rgb(var(--color-x) / <alpha-value>)` estático; sigue en v3; verificación visual de los 8 temas | S1, S5 | rama propia | pendiente |
| T3 | **Fase 2 — salto a v4**: `@import "tailwindcss"`, tokens a `@theme inline` renombrados (`--tpl-*`), `@tailwindcss/vite`, fuera `tailwind.config.js` y `postcss.config.js`, aplicar los renombres de S2 | S2, S6 | rama propia, ejecuta después de T2 | pendiente |
| T4 | **Fase 3 — verificación**: 8 temas × login, dashboard, usuarios, auditoría, perfil y modales; contraste ≥4,5:1; `pnpm build`; revisión de `space-y` y `divide-y` | S3 | inline | pendiente |

Secuencia: T1 y T2 pueden ir juntas en una rama (T2 depende de que T1 no toque las mismas líneas). T3 es su propia rama y no se mezcla con nada más: si algo se ve distinto, tiene que ser atribuible a v4.

## Verificación

- `pnpm build` en `frontend/` (no hay runner de tests ni lint en el proyecto).
- Paridad de tokens por tema: un script de una corrida que compare el conjunto de claves `--color-*` de los ocho bloques; hoy dan 47/47/47/47/47/47/47.
- Checklist manual por tema, en cada fase. Es la única prueba real de que no cambió la identidad visual.

## Log

**L1 (solicitud original, verbatim):**

> quiero evaluar la dificultad y superficie de cambio que implica actualizar la version de tailwind a la actual.

**L2 (evidencia):** evaluación read-only del frontend sobre `c920944`, con `path:line` en cada afirmación; los conteos de S1–S4 salen de greps sobre `frontend/src`, no de estimaciones.

**L3 (decisiones):** la ruta CSS-first (S6) se elige **después** de sacar la color-función JS, no antes; el renombre de tokens a `--tpl-*` evita la colisión con el namespace de v4; Fase 2 va en rama propia y sin mezclar con otras unidades; no se agregan dependencias más allá de las dos de Tailwind 4.

**L4 (por qué no se hace ahora):** el proyecto no tiene runner de tests de UI ni CI, así que la verificación de las cuatro fases es visual y manual. Eso hace que el salto a v4 sea caro de validar y barato de romper: conviene tener las ocho paletas completas y el terreno limpio (T1, T2) antes de intentarlo.
