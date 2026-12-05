import Icon from './Icon';

/**
 * Estado vacío de una tabla o listado: contenedor, medallón con ícono, título y
 * descripción.
 *
 * Migra sólo los sitios cuya cadena de clases es exacta (Usuarios y Auditoría).
 * Las otras dos vistas que se parecen —`DashboardUnavailable` y `NotFoundPage`—
 * siguen inline porque cambian el contenedor, el medallón, el tamaño del ícono y
 * la tipografía del título; adoptar esta primitiva alteraría su DOM.
 *
 * El texto descriptivo se pasa como `children` para no imponer párrafos que hoy
 * tienen contenido y clases distintas en cada página.
 *
 * @param {object} props
 * @param {string} props.icono - Nombre del ícono de Material Symbols
 * @param {string} props.titulo - Título del estado vacío
 * @param {React.ReactNode} props.children - Descripción
 */
export default function EmptyState({ icono, titulo, children }) {
  return (
    <div className="p-xl flex flex-col items-center justify-center space-y-sm text-center">
      <div className="w-16 h-16 rounded-full bg-outline-variant/10 text-outline flex items-center justify-center">
        <Icon name={icono} size="36px" />
      </div>
      <h3 className="text-label-lg font-bold text-on-surface">{titulo}</h3>
      <p className="text-body-sm text-on-surface-variant max-w-sm">{children}</p>
    </div>
  );
}
