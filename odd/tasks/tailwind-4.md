# Migración a Tailwind 4

> Objetivo: pasar de `tailwindcss@3.4.17` a la versión actual sin cambiar la identidad visual de los ocho temas.
> Estado: **T1, T2 y T3 cerradas** (`9606693`, `42cda17` en `main`; `f6980b9`, `cc611b4` en `refactor/tailwind-fase-2`), 2026-12-04. **T4 en curso**: contraste medido, R-35..R-37 cerrados; quedan R-38 y R-39 (paleta de `outline` y de las superficies altas) y tu recorrido visual de los ocho temas.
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
| T1 | **Fase 0 — preparación sin cambio visual**: borrar las clases muertas, `flex-shrink-0`→`shrink-0` (6), y saldar los selectores de matrix | S4, S2 | inline, `main` | hecho (regla A borrada por muerta; regla B diferida a T3) |
| T2 | **Fase 1 — sacar `withOpacity()`**: los 47 colores pasan a `rgb(var(--color-x) / <alpha-value>)` estático; sigue en v3; verificación visual de los 8 temas | S1, S5 | rama propia | hecho en `refactor/tailwind-fase-1` |
| T3 | **Fase 2 — salto a v4**: `@import "tailwindcss"`, tokens a `@theme inline` renombrados (`--tpl-*`), `@tailwindcss/vite`, fuera `tailwind.config.js` y `postcss.config.js`, aplicar los renombres de S2 | S2, S6 | rama propia, ejecuta después de T2 | hecho en `refactor/tailwind-fase-2` |
| T4 | **Fase 3 — verificación**: 8 temas × login, dashboard, usuarios, auditoría, perfil y modales; contraste ≥4,5:1; `pnpm build`; revisión de `space-y` y `divide-y` | S3 | inline | parcial: R-35..R-37 cerrados; R-38/R-39 abiertos |

Secuencia: T1 y T2 pueden ir juntas en una rama (T2 depende de que T1 no toque las mismas líneas). T3 es su propia rama y no se mezcla con nada más: si algo se ve distinto, tiene que ser atribuible a v4.

## Verificación

- `pnpm build` en `frontend/` (no hay runner de tests ni lint en el proyecto).
- Paridad de tokens por tema: un script de una corrida que compare el conjunto de claves `--color-*` de los ocho bloques; hoy dan 47/47/47/47/47/47/47.
- Checklist manual por tema, en cada fase. Es la única prueba real de que no cambió la identidad visual.

## Detalle de ejecución — T1 (Fase 0: preparación)

Objetivo: dejar el árbol sin deuda que estorbe a v4, **sin cambiar nada visual**. Rama nueva desde `main` (o desde `fix/temas-y-limpieza` ya mergeada). No toca la versión de Tailwind.

### T1.1 — Borrar las 12 clases muertas

No existen en `tailwind.config.js`, así que hoy no renderizan nada. Al quitarlas, el resultado visual debe ser idéntico:

| Archivo | Líneas | Clases |
|---|---|---|
| `frontend/src/pages/Users/UserDetailModal.jsx` | 51 | `text-title-*` |
| `frontend/src/pages/Profile/ProfilePage.jsx` | 374, 712, 806 | `text-title-*` / `text-label-xs` / `font-title-lg` |
| `frontend/src/pages/Dashboard/DashboardUnavailable.jsx` | 17 | `text-title-*` |
| `frontend/src/pages/Profile/ProfilePage.jsx` | 711, 781, 783 | `animate-fade-in` / `animate-scale-in` |

Antes de borrar, confirmá con grep que no hay ninguna definición de esos nombres en `index.css` ni en la config. Si alguna sí existe, la tarea es distinta: **no la borres**, reportalo.

**Verificado al escribir este plan**: ninguna de las doce está definida. Ojo con una trampa: `index.css:831` define `.animate-fade-in-up`, que **no** es `animate-fade-in`. El primero se usa y existe; el segundo no existe en ningún lado, así que las tres apariciones de `ProfilePage.jsx` se pueden borrar sin efecto visual.

Las doce clases del plan son muertas, pero el inventario estaba incompleto. Confirmado contra `tailwind.config.js` (los `fontSize`/`fontFamily` no tienen claves `title-*` ni `label-xs`) y contra `index.css` (no hay `.animate-fade-in` ni `.animate-scale-in`; sólo `.animate-fade-in-up`, `.animate-gradient`, `.animate-pulse-ring`, `.animate-modal-enter`). Además de las doce aparecieron cinco usos no inventariados: `text-title-md` en `ConfirmActionModal.jsx:80`, `ResetPasswordModal.jsx:74`, `TemporaryPasswordModal.jsx:54`, `UserDetailModal.jsx:51` y `text-title-sm` en `ProfilePage.jsx:806`. Los 17 usos se borraron en 8 archivos; grep de cierre vacío y `pnpm build` OK (268 módulos, 12,01 s).

### T1.2 — Fijar color a los cuatro bordes → **descartado, falsos positivos**

El plan los contó con un grep de `border` desnudo, pero los cuatro casos ya reciben color por un ternario en el mismo `className`, así que **no** dependen del default `gray-200` de v3:

- `Input.jsx:40` → `border-outline-variant/40 hover:border-outline` o `border-error` (`:49-50`).
- `UserFormPage.jsx:315` → ternario en `:320`; `:389` → ternario en `:393`; `:448` → ternario en `:452`.

No se tocó ninguno. Lo que sí quedó verificado es que `--color-outline-variant` y `--color-outline` están definidos en los **8** bloques de tema, así que el token correcto existe si alguna vez hace falta fijarlo.

### T1.3 — `flex-shrink-0` → `shrink-0`

Válido en v3 y en v4. Seis usos:

`AuditoriaPage.jsx:432` · `AuditoriaDetailModal.jsx:137` · `ResetPasswordModal.jsx:83` · `TemporaryPasswordModal.jsx:64` · `UserDetailModal.jsx:84` · `UserFormPage.jsx:283`

Ya hay cuatro `shrink-0` en el código (p. ej. `ProfilePage.jsx:739`): la convención existe.

### T1.4 — Reemplazar los dos selectores frágiles de matrix

En `frontend/src/index.css` (las líneas del plan, 682/688, están desfasadas; hoy son **744 y 750**, y el bloque lleva encima un comentario que las declara deuda y prohíbe tocarlas sin acuerdo):

- `:744` — `[data-theme="matrix"] main>div>div>div:first-child.rounded-xl`
- `:750` — `[data-theme="matrix"] main div:has(~form)`

**Medición (no supuesta).** `<main>` existe en un solo lugar, `AppLayout.jsx:25`, y sólo envuelve las rutas protegidas anidadas (`App.jsx:98`). `LoginPage` (`App.jsx:83`) y `ChangePasswordPage` (`App.jsx:97`) quedan **fuera** de `AppLayout`, así que ninguna de las dos reglas puede pintar el login.

- **Regla A (`:744`) pinta nada hoy.** El recorrido real del dashboard es `main` → wrapper `div.space-y-lg` (`DashboardPage.jsx`) → raíz de `HeroSection` (`DashboardPage.jsx:24`, que ya es `rounded-xl` en profundidad 2). En profundidad 3, el primer hijo de `AdminDashboard` es `div.grid` sin `rounded-xl` (`AdminDashboard.jsx:17`), y los hijos de `QuickActions` son `<Link>` (`QuickActions.jsx:44`), no `div`. No existe el `div.rounded-xl` primero-hijo que la regla exige: **se rompió en silencio**, que es exactamente la trampa que el comentario del CSS advierte. Borrarla no cambia nada visual.
- **Regla B (`:750`) sí pinta.** Matchea todo `div` dentro de `main` que tenga un `<form>` como hermano posterior. Hay `div` con hermano `<form>` en tres páginas: `UserFormPage.jsx:188` (el encabezado de la página, hermano del `<form>` de `:214`), `ProfilePage.jsx` (formularios en `:425` y `:670`) y `AuditoriaPage.jsx` (formulario de `:400`). Reproducirla con clases semánticas exige fijar los matches exactos de las tres páginas: no es el cambio “sin efecto visual” de una línea que el plan suponía.

**Decisión del humano (2026-12-04): cerrar T1 ya, borrando la regla A por muerta y difiriendo la regla B a T3.** Fundamento: T3 reescribe selectores de todos modos, y tocar el tema `matrix` sin verificación visual automatizada agrega riesgo a una fase que se definió como “sin cambio visual”. La regla B quedó en `index.css` con la medición de sus matches escrita al lado.

### Verificación de T1

1. `pnpm build` en `frontend/` → debe pasar.
2. Recorrer los **ocho temas** y confirmar que no cambió nada: login, dashboard, usuarios (lista + formulario), auditoría, perfil y un modal.
3. Greps de cierre: sin `flex-shrink-0`, sin `text-title-`, sin `text-label-xs`, sin `font-title-lg`, sin `animate-fade-in`/`animate-scale-in`, y `index.css` sin `div>div>div:first-child`. La regla `div:has(~form)` **se conserva por decisión** y queda como deuda de T3.
4. Commit único: `refactor(frontend): preparar estilos para Tailwind 4`.

### Qué NO entra en T1

- `withOpacity()` y los 47 colores (es T2).
- La versión de Tailwind (es T3).
- `space-y-*` y `divide-y`: se revisan en T4, que es donde el cambio de selector se puede ver.

---

## Detalle de ejecución — T2 (Fase 1: sacar `withOpacity()`)

Rama `refactor/tailwind-fase-1`, un archivo: `frontend/tailwind.config.js`. Sigue en **v3**: no se toca la dependencia ni el CSS.

**Qué se hizo.** Se borró el helper `withOpacity()` y los 47 colores pasaron de `withOpacity('--color-x')` a la cadena estática `'rgb(var(--color-x) / <alpha-value>)'`. Cero funciones JS en el bloque `colors`, que es justo lo que `@theme` de v4 necesita para poder volcarlos a CSS.

**Por qué `<alpha-value>` y no un literal.** v3 llama la color-función con `opacityValue` y emite `rgb(var(--color-x) / var(--tw-bg-opacity, 1))` cuando no hay modificador, y `rgb(var(--color-x) / .3)` cuando lo hay. La forma estática con `<alpha-value>` reproduce exactamente los dos casos, pero sin la variable `--tw-*-opacity`. Antes de cambiar se verificó que **nadie usa utilidades `*-opacity-*`** (0 usos), que es la única cosa que esa variable habilitaba.

**Verificación (diferencial, no visual).** Se compiló el CSS con el código anterior y se guardó como referencia; luego se compiló el nuevo y se compararon los dos conjuntos de declaraciones con esta normalización: `var(--tw-<utilidad>-opacity, 1)` → `1` y ` / 1)` → `)`. Resultado: **0 líneas de diferencia** tras ordenar y dividir por `;`. Tamaño 51.634 → 51.654 bytes (la diferencia son los nombres de variable que ya no se emiten).

**Comprobaciones puntuales.** Sin modificador se emite `rgb(var(--color-primary) / 1)`; con modificador, `rgb(var(--color-outline-variant) / .1|.15|.2|.3)`. Queda **una** referencia a `--tw-bg-opacity` en el CSS, y es de `amber-500` de la **paleta por defecto** de Tailwind, no de un token propio: queda igual que antes y v4 la maneja nativa.

**Pendiente.** `pnpm build` OK, pero la paridad de los ocho temas sigue siendo visual y manual: los valores RGB de los tokens no los toqué, sólo cambió la forma en que la config los entrega.

---

## Detalle de ejecución — T3 (Fase 2: salto a v4)

Rama `refactor/tailwind-fase-2`: 19 archivos. `tailwindcss 4.3.5` + `@tailwindcss/vite 4.3.5` instalados; `postcss` y `autoprefixer` **retirados** (el plugin de Vite los absorbe: el build pasa sin `postcss.config.js`).

**Qué se hizo.** `@import "tailwindcss"` en lugar de las tres directivas; `@theme inline` con los 47 `--color-x: rgb(var(--tpl-x))`, los 9 `--spacing-*`, los 11 `--font-*` y los 10 `--text-*` con `--line-height`/`--letter-spacing`/`--font-weight`; las 376 declaraciones de los ocho bloques pasaron a `--tpl-*`; fuera `tailwind.config.js` y `postcss.config.js`; renombres de S2 aplicados con los conteos medidos (`shadow-sm`→`shadow-xs` 15, `outline-none`→`outline-hidden` 13, `backdrop-blur-sm`→`backdrop-blur-xs` 8, `bg-gradient-to-`→`bg-linear-to-` 2, un `rounded` desnudo→`rounded-sm`). Los `divide-y` ya tenían color y no hubo que tocarlos.

**Donde v4 obligó a decidir.**

1. **`@theme inline` no emite los `--color-*` como variables.** `src/main.jsx` tenía 7 `style` inline del Toaster con `rgb(var(--color-*))`: se habrían convertido en `rgb(rgb(...))` inválido. Pasaron a `--tpl-*`. Esto no estaba en el enunciado del plan y es el motivo por el que conviene revisar el Toaster en los ocho temas.
2. **`borderRadius` no se declara**: `--radius-sm/lg/xl` de v4 coinciden con los valores de la config borrada. Sólo cambia `rounded-full` (infinito de v4), equivalente en píldoras y círculos.
3. **Compatibilidad base**, tal como recomienda la guía oficial: `border-color: var(--color-gray-200, currentColor)` global (preserva el default de v3 para cualquier borde sin color) y `cursor: pointer` en botones (v4 usa `cursor: default`). Sin `@custom-variant dark`: hay **0** usos de `dark:`.
4. **Degradados**: v4 interpola en `oklab` bajo `@supports`, v3 lo hacía en sRGB. Los dos `bg-linear-to-*` (Dashboard y Login) pueden verse levemente distintos: **entra en T4**.
5. **`space-y-*` (44) y `divide-y` (2)** cambian al selector `> :not(:last-child)` con `margin-block`: es S3 y se revisa en T4.

**Verificación.** `pnpm build` exit 0 (268 módulos, 4,71 s). Greps de cierre: 47 `--color-*` (todas dentro de `@theme inline`), 376 `--tpl-*` (8 bloques × 47, conjuntos idénticos), 0 residuos de `shadow-sm`/`outline-none`/`backdrop-blur-sm`/`bg-gradient-to-`, configs de v3 ausentes. En `dist`: `.bg-primary`, `.text-on-surface`, `.space-y-lg`, `.shadow-xs`, `.rounded-sm`, `.bg-linear-to-r`, `.bg-background` (clase de `index.html`) y las cuatro clases `animate-*` propias. El CSS emitido pasó de 51,6 kB a 66,05 kB; el aumento es del framework (`@property`, preflight y defaults de v4), no de tokens propios.

**Pendiente: T4.** Es la única verificación real que queda y es visual: ocho temas × login, dashboard, usuarios, auditoría, perfil y modales, con atención a degradados, `space-y-*`, `divide-y`, el Toaster y el tema matrix.

---

## Detalle de ejecución — T4 (verificación de contraste, parcial)

**El contraste no pasó.** Se midió cada par de tokens en los ocho temas con la fórmula WCAG (luminancia relativa sRGB) y se cruzó con el uso real de cada par en el JSX, para no reportar combinaciones que la UI nunca renderiza. `pnpm build` exit 0. **Ninguno de estos fallos los introdujo la migración**: los 376 valores de token son idénticos antes y después de T3 (comparados como conjunto, 0 diferencias) y las clases son preexistentes.

**Corregido en esta fase** (era `text-white` hardcodeado sobre fondos de token, prohibido por la convención del proyecto):

| Archivo | Cambio | Efecto |
|---|---|---|
| `UsersStatsCard.jsx:27` | `group-hover:text-white` → `text-on-secondary` | dark 1,67→11,01 · matrix 1,84→10,66 |
| `AuditStatsCard.jsx:19` | `group-hover:text-white` → `text-on-tertiary` | dark 1,73→9,32 · matrix 1,28→15,33 |
| `QuickActions.jsx:48` | `group-hover:text-white` → `text-on-primary` | dark 1,75→9,44 · matrix 1,37→14,40 |

**Corregido en segundo paso (paleta de R-35..R-37, 8 tokens, tono y saturación preservados)**: se ajustó la luminosidad del token que cerraba cada par, eligiendo entre mover el `on-*` o mover la base **la opción que no introducía ningún fallo nuevo** en los 8 temas. Los 8 pares quedaron entre 4,55 y 4,61.

| Tema | Token ajustado | Valor anterior | Valor nuevo | Par |
|---|---|---|---|---|
| `midnight` | `secondary` (base) | 129 140 248 | 86 101 246 | 2,98 → 4,58 |
| `midnight` | `on-tertiary` | 255 255 255 | 76 76 76 | 1,86 → 4,61 |
| `midnight` | `on-error` | 255 255 255 | 51 51 51 | 2,77 → 4,57 |
| `matrix` | `on-error` | 255 255 255 | 33 33 33 | 3,52 → 4,57 |
| `ocean` | `primary-container` (base) | 48 128 224 | 32 113 211 | 3,78 → 4,58 |
| `red` | `primary-container` (base) | 220 54 46 | 219 50 42 | 4,45 → 4,55 |
| `rose` | `primary-container` (base) | 206 63 109 | 204 55 103 | 4,31 → 4,56 |
| `slate` | `primary-container` (base) | 104 122 155 | 97 115 147 | 4,12 → 4,55 |

**Efecto visual que hay que mirar en T4**: en `midnight` y `matrix` el texto de `on-tertiary` y `on-error` pasa de blanco a gris oscuro, porque sus bases son claras (teal 400 y rojos claros). Oscurecer la base habría destruido la identidad neón de esos temas.

**Último `text-white` eliminado**: al oscurecer `primary-container`, `white/primary-container` pasó a 4,66–4,87 y `on-primary-container/primary-container` a 4,55–4,58, así que `UsersStatsCard.jsx:20` ya puede usar el token. Ya no queda ningún `text-white` en `src/`.

### Riesgos de contraste: estado

- **R-35 — `midnight`, contraste insuficiente: CERRADO** con los tres tokens de la tabla (`secondary`, `on-tertiary`, `on-error`).
- **R-36 — `matrix`, botón destructivo: CERRADO** con `on-error` 33 33 33 (3,52 → 4,57).
- **R-37 — `primary-container` en cuatro temas: CERRADO** oscureciendo la base en ocean, red, rose y slate; el `on-*` ya alcanza 4,55–4,58 y además el blanco también pasa.
- **R-38 — `outline` como texto, ABIERTO (7 de 8 temas)**: contra `surface-container-low`, que es el fondo real de los inputs donde viven `placeholder:text-outline` y los íconos de `text-outline`, falla en default 4,06, red 4,06, rose 4,05, ocean 4,08, slate 4,00, matrix 3,98 y midnight 3,75; **`dark` pasa con 5,71**. Es una brecha chica: el valor necesario, con el tono intacto, se aparta 3 a 16 unidades —

  | Tema | Actual | Necesario |
  |---|---|---|
  | default, red | 111 122 112 | 104 114 105 |
  | matrix | 0 130 40 | 0 141 43 |
  | midnight | 100 116 139 | 113 130 153 |
  | ocean, slate | 115/116 119/120 127/128 | 108 111 119 |
  | rose | 132 115 119 | 123 107 111 |

  **La tensión**: `border-outline` se usa 5 veces como color de borde (3 archivos), y en matrix y midnight el ajuste **aclara** el token, así que los bordes quedarían más claros.
- **R-39 — superficies altas: LATENTE, no es un defecto actual.** `bg-surface-container-high` y `bg-surface-variant` tienen **cero usos** en todo `src/`, así que ninguno de sus pares se renderiza hoy. Si alguna vez se usan, fallan: `error/surface-container-high` dark 3,32 y midnight 3,74, `primary/surface-container-high` dark 4,33, `tertiary/surface-container-high` dark 4,38, `on-surface-variant/surface-container-high` midnight 4,04 y `primary/surface-variant` ocean 4,36. Se deja como compuerta documentada, no como trabajo pendiente.

**Pares descartados como teóricos**: `on-tertiary/tertiary` y `on-secondary/secondary` no se renderizan como texto sobre fondo sólido en ninguna pantalla; todos sus usos reales son `*-container`.

**Falta**: el recorrido visual de los ocho temas (login, dashboard, usuarios, auditoría, perfil y modales) con foco en degradados (`oklab`), `space-y-*`/`divide-y`, el Toaster y el tema matrix.

---

## Cómo retomar en una sesión nueva

1. Mergear `fix/temas-y-limpieza` a `main` y crear la rama de T1 desde ahí.
2. Pedirle al agente: *«Leé `odd/tasks/tailwind-4.md` y la memoria del proyecto; ejecutá T1»*. El documento tiene las cuatro fases, la superficie medida y esta lista de archivos.
3. Contexto que **no** está en este documento y conviene leer de memoria: reglas operativas (cero secretos, no desactivar seguridad, commits solo propuestos), ruteo de base por entorno, despliegue en Render/Vercel y su calibración de `TRUST_PROXY`.

## Log

**L1 (solicitud original, verbatim):**

> quiero evaluar la dificultad y superficie de cambio que implica actualizar la version de tailwind a la actual.

**L2 (evidencia):** evaluación read-only del frontend sobre `c920944`, con `path:line` en cada afirmación; los conteos de S1–S4 salen de greps sobre `frontend/src`, no de estimaciones.

**L3 (decisiones):** la ruta CSS-first (S6) se elige **después** de sacar la color-función JS, no antes; el renombre de tokens a `--tpl-*` evita la colisión con el namespace de v4; Fase 2 va en rama propia y sin mezclar con otras unidades; no se agregan dependencias más allá de las dos de Tailwind 4.

**L5 (evidencia de ejecución de T1, 2026-12-04):** T1.1 y T1.3 aplicadas en 9 archivos; `pnpm build` OK (268 módulos, 12,01 s) y greps de cierre vacíos. T1.2 descartada como falso positivo. T1.4 resultó no ser mecánica: la regla A es CSS muerto y la B tiene efecto real en tres páginas; el mapeo está medido arriba.

**L6 (decisión del humano, 2026-12-04, verbatim):**

> Cerrar T1 ya: borrar la regla muerta y diferir la B a T3

Aplicada: regla A eliminada de `index.css`, regla B conservada con su medición anotada, T1 cerrada en el commit `9606693`.

**L7 (ejecución de T2, 2026-12-04):** helper borrado y 47 colores a `'rgb(var(--color-x) / <alpha-value>)'`. Verificado por diferencia de CSS compilado normalizado: 0 líneas. Sigue en v3. No se tocaron los valores de los tokens.

**L8 (ejecución de T3, 2026-12-04, rama `refactor/tailwind-fase-2`):** v4 instalado, CSS-first con `@theme inline`, 376 tokens a `--tpl-*`, configs de v3 borradas, `postcss`/`autoprefixer` retirados y renombres de S2 aplicados. `pnpm build` exit 0. Hallazgo no previsto: `@theme inline` no emite los `--color-*`, así que los `style` inline del Toaster en `main.jsx` hubo que pasarlos a `--tpl-*`. Commit `f6980b9`.

**L9 (T4 parcial, 2026-12-04):** la verificación de contraste se hizo con un script de una corrida sobre los tokens de `index.css` cruzado con el uso real en JSX. No pasó: 4 fallos de paleta abiertos como R-35 (midnight: secondary 2,98, tertiary 1,86, error 2,77), R-36 (matrix: error 3,52) y R-37 (primary-container en ocean/red/rose/slate, 3,78 a 4,45). Se corrigieron 3 `text-white` hardcodeados que fallaban en dark y matrix. **Decisión del humano: sólo el swap de tokens; la paleta queda como deuda.**

**L10 (frontera de entrega, 2026-12-04):** la rama `refactor/tailwind-fase-2` acumula 1.281 líneas propias en 3 commits, por encima del slice de ~400 líneas. No se parte porque T3 es todo o nada a nivel build (los nombres de v4 no existen en v3) y T1/T2 ya están en `main`. Al publicar, la forma elegida es una sola PR con el rango completo, no slices encadenados.

**L11 (corrección de paleta, 2026-12-04):** el humano pidió continuar con las correcciones. Se ajustaron 8 tokens (sólo luminosidad, tono y saturación preservados) eligiendo en cada caso entre mover el `on-*` o mover la base la opción que no introducía fallos nuevos; los 8 pares objetivo quedaron entre 4,55 y 4,61. Se eliminó el último `text-white` de `src/`. R-35, R-36 y R-37 cerrados. Abiertos: **R-38** (`outline` como texto, 3,46–4,47 en los ocho temas) y **R-39** (textos sobre `surface-container-high`/`surface-variant` en dark, midnight y ocean), ambos porque el token afectado también pinta bordes o superficies y la decisión es de diseño.

**L4 (por qué no se hace ahora):** el proyecto no tiene runner de tests de UI ni CI, así que la verificación de las cuatro fases es visual y manual. Eso hace que el salto a v4 sea caro de validar y barato de romper: conviene tener las ocho paletas completas y el terreno limpio (T1, T2) antes de intentarlo.
