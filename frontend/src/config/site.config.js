// ═══════════════════════════════════════════════════════════════
//  site.config.js — Referencia de identidad del sitio
//
//  Este archivo documenta los valores configurables del sitio.
//  El browser los consume directamente desde index.html,
//  NO desde aquí (evita flash de tema, título y fuente).
//
//  Si cambias algo aquí, actualiza también index.html:
//    · siteTitle        → <title>
//    · siteDescription  → <meta name="description">
//    · themeColorMeta   → <meta name="theme-color">
//    · favicon          → <link rel="icon">
//    · defaultTheme     → script bloqueante (fallback del tema)
//    · themes           → lista literal del script bloqueante
//    · typography       → <link> de Google Fonts
//
//  Deuda conocida (no resuelta a propósito): `themeColorMeta` duplica el
//  <meta name="theme-color"> de index.html. Es el mismo caso que el título y la
//  descripción —el browser necesita el valor antes de ejecutar JS—, así que la
//  duplicación se documenta y se mantiene sincronizada a mano.
// ═══════════════════════════════════════════════════════════════

// ─── Comprobaciones manuales al tocar temas o paletas ──────────
// No hay runner de tests en el frontend, así que esto se revisa a mano:
//  1. Con sesión iniciada, cambiar a cada uno de los 8 temas desde el selector
//     de la barra superior (teclado: Tab hasta el selector, flechas para elegir).
//  2. En cada tema, mirar /login (panel izquierdo + formulario) y / (hero del
//     dashboard): el texto sobre el primario debe leerse en los 8.
//  3. Recargar con F5 sin cambiar de tema: el tema elegido debe persistir y no
//     debe verse el flash de otro tema (script bloqueante).
//  4. Con `ui-storage` inválido (por ejemplo theme: "inexistente") se debe ver el
//     tema por defecto (Esmeralda), no la paleta roja de :root.
//  5. Los toasts (éxito y error) deben usar los colores del tema activo.

export const siteConfig = {
  // ─── Identidad ────────────────────────────────────────────────
  siteName: 'Mi Plantilla',
  siteTitle: 'Mi Plantilla | Panel de Control',
  siteDescription: 'Plantilla de Login y Control de Usuarios',

  // Ruta relativa al directorio /public
  favicon: '/vite.svg',

  // ─── Temas ────────────────────────────────────────────────────
  // Lista canónica (id + etiqueta) de los temas disponibles: es la única
  // fuente del código de la app. La consumen el selector de tema
  // (components/ui/ThemeSelector.jsx) y la validación del store
  // (stores/uiStore.js), así que un `id` de aquí es el único valor aceptado
  // en `ui-storage`.
  //
  // El script bloqueante de index.html NO puede importar este módulo: allí la
  // lista se repite literal (solo los `id`) y debe coincidir con este array.
  // Cada `id` necesita además su bloque [data-theme="id"] en index.css.
  themes: [
    { id: 'default', label: 'Esmeralda' },
    { id: 'red', label: 'Rojo' },
    { id: 'ocean', label: 'Océano' },
    { id: 'rose', label: 'Rosa' },
    { id: 'slate', label: 'Pizarra' },
    { id: 'dark', label: 'Oscuro' },
    { id: 'midnight', label: 'Medianoche' },
    { id: 'matrix', label: 'Matrix' },
  ],

  // ─── Tema por defecto ─────────────────────────────────────────
  // Debe existir en `themes` y tener su bloque [data-theme] en index.css.
  // Es además el fallback del script bloqueante de index.html y el valor al
  // que cae un `ui-storage` con un tema desconocido.
  defaultTheme: 'default',

  // ─── Meta theme-color (barra de navegación en móviles) ────────
  // Duplicado a propósito en index.html (ver nota de cabecera). Valor estático:
  // no sigue al tema elegido porque el browser lo lee antes de aplicar el tema.
  themeColorMeta: '#006a3b',

  // ─── Tipografía ───────────────────────────────────────────────
  // Actualiza ambos valores en conjunto, y también en index.html
  typography: {
    fontFamily: 'Montserrat',
    googleFontsUrl:
      'https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&display=swap',
  },
};
