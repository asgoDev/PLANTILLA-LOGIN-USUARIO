/**
 * Tarjeta contenedora.
 *
 * Reúne las dos cadenas de contenedor de nivel superior que estaban copiadas en
 * las páginas de listado:
 *
 * - `panel`: bloque interno con relleno propio (filtros y búsqueda).
 * - `tabla`: bloque contenedor de una tabla, sin relleno, que recorta a su hijo.
 *
 * Se declaran como cadenas completas (no como base + `className`) para que la
 * clase que llega al DOM sea exactamente la que estaba escrita en cada página.
 * Las tarjetas con otras combinaciones (métricas del dashboard, cabeceras y pies
 * redondeados de formulario, modales) siguen inline: difieren en relleno, radio u
 * opacidad del borde, así que no comparten cadena.
 */
const variantes = {
  panel:
    'bg-surface-container-lowest rounded-xl p-md border border-outline-variant/10 shadow-xs space-y-md',
  tabla:
    'bg-surface-container-lowest rounded-xl border border-outline-variant/10 shadow-xs overflow-hidden',
};

/**
 * @param {object} props
 * @param {'panel'|'tabla'} [props.variante] - Cadena de clases a aplicar
 * @param {React.ReactNode} props.children
 */
export default function Card({ variante = 'panel', children }) {
  return <div className={variantes[variante]}>{children}</div>;
}
