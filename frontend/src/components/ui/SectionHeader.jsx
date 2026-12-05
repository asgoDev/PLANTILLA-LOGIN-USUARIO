import Icon from './Icon';

/**
 * Cabecera de sección de formularios y paneles.
 *
 * Absorbe el bloque `ícono + etiqueta` que estaba copiado en `UserFormPage` y
 * `ProfilePage`. `borde` reproduce las dos cadenas de contenedor que existen hoy:
 *
 * - `bajo`: la sección abre un bloque (`border-b`).
 * - `doble`: la sección va en medio de un bloque ya abierto por arriba y por
 *   abajo (`border-y`).
 *
 * Las secciones cuya cabecera comparte la fila con otro contenido (contenedor
 * `justify-between` y un hijo extra a la derecha) no usan esta primitiva: su DOM
 * tiene un nivel más y adoptar el componente cambiaría la estructura.
 */
const contenedores = {
  bajo: 'px-lg py-md border-b border-outline-variant/15 flex items-center gap-sm',
  doble: 'px-lg py-md border-y border-outline-variant/15 flex items-center gap-sm',
};

/**
 * @param {object} props
 * @param {string} props.icono - Nombre del ícono de Material Symbols
 * @param {'bajo'|'doble'} [props.borde] - Separadores del contenedor
 * @param {React.ReactNode} props.children - Texto de la sección
 */
export default function SectionHeader({ icono, borde = 'bajo', children }) {
  return (
    <div className={contenedores[borde]}>
      <Icon name={icono} size="18px" className="text-primary" />
      <span className="text-label-lg font-semibold text-on-surface-variant uppercase tracking-wide">
        {children}
      </span>
    </div>
  );
}
