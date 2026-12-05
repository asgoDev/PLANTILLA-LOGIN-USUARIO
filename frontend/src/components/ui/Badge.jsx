/**
 * Insignia presentacional.
 *
 * Aporta **sólo la forma** —layout, relleno, radio y tipografía— del `span` que
 * hoy está copiado en las tablas, en las cabeceras de detalle y en el perfil.
 *
 * No unifica la semántica de colores. Cada página conserva su mapa
 * (`renderRoleBadge`, `renderEstadoBadge`, `renderResultadoBadge`,
 * `renderAccionBadge`, `renderModuloBadge`) y pasa sus clases de color por
 * `className`, que se anexa al final de la cadena base. Es la decisión registrada
 * en S6: los conjuntos de semántica no comparten nombres, así que un mapa único
 * sería una abstracción falsa.
 *
 * Tamaños: son los dos que existen hoy y son carácter-idénticos.
 *
 * - `sm`: celdas de tabla y cabecera de `UserDetailModal`.
 * - `md`: cabecera de `AuditoriaDetailModal`.
 *
 * `conGap` reproduce el `gap-1` de las insignias que llevan un punto o un ícono
 * delante. El orden de las clases emitidas es el mismo que tenía cada sitio:
 * base + `className`, así que el atributo `class` del DOM no cambia.
 *
 * Los badges cuyo contenedor difiere de estas dos variantes (por ejemplo el del
 * perfil, que usa `text-label-sm`) siguen inline: forzarlos cambiaría el tamaño
 * de letra.
 */
const TAMANOS = {
  sm: 'px-2.5 py-0.5 rounded-full text-xs font-semibold',
  md: 'px-3 py-1 rounded-full text-xs font-bold',
};

/**
 * @param {object} props
 * @param {'sm'|'md'} [props.variante] - Tamaño de la insignia
 * @param {boolean} [props.conGap] - Añade `gap-1` para punto o ícono inicial
 * @param {string} [props.className] - Clases de color y extras de la página
 * @param {React.ReactNode} props.children
 */
export default function Badge({ variante = 'sm', conGap = false, className, children }) {
  const clases = `inline-flex items-center${conGap ? ' gap-1' : ''} ${TAMANOS[variante]}${
    className ? ` ${className}` : ''
  }`;

  return <span className={clases}>{children}</span>;
}
