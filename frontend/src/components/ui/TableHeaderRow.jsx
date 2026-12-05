const CLASES_FILA =
  'bg-surface-container-low border-b border-outline-variant/20 text-on-surface-variant font-label-lg text-xs uppercase tracking-wider';

const CLASES_CELDA = 'py-md px-lg';

/**
 * Fila de cabecera de tabla.
 *
 * Absorbe el `<tr>` de cabecera y las celdas `<th className="py-md px-lg">` que
 * estaban copiadas en las tablas de Usuarios y Auditoría.
 *
 * `columnas` acepta etiquetas (`'Fecha'`) o celdas con clases propias
 * (`{ etiqueta: 'Detalle', className: 'sr-only' }`). Un valor falsy se omite, así
 * la columna condicional de acciones se declara como `isAdmin && { … }`.
 *
 * @param {object} props
 * @param {Array<string | { etiqueta: string, className?: string } | false>} props.columnas
 */
export default function TableHeaderRow({ columnas }) {
  return (
    <tr className={CLASES_FILA}>
      {columnas.filter(Boolean).map((columna, indice) => {
        const { etiqueta, className } =
          typeof columna === 'string' ? { etiqueta: columna, className: '' } : columna;

        return (
          <th key={indice} className={className ? `${CLASES_CELDA} ${className}` : CLASES_CELDA}>
            {etiqueta}
          </th>
        );
      })}
    </tr>
  );
}
