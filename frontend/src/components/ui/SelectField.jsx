import { forwardRef } from 'react';

/**
 * Clases de los `<select>` de filtros (Usuarios y Auditoría).
 *
 * Es la cadena que estaba copiada en las páginas. Se declara una sola vez para
 * que un cambio de estilo no deje los filtros desalineados entre sí.
 */
const CLASES_SELECT =
  'w-full bg-surface-container-low border border-outline-variant/40 rounded-lg pl-10 pr-4 py-2 text-body-sm font-montserrat focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all appearance-none cursor-pointer';

/**
 * `select` reutilizable para los filtros con ícono a la izquierda.
 *
 * Reenvía todas las props (`value`, `onChange`, `disabled`, `aria-*`, el spread de
 * `{...register(...)}` de React Hook Form, etc.) y el `ref`, y acepta `className`
 * adicional, que se agrega al final sin reemplazar las clases base.
 *
 * `appearance-none cursor-pointer` oculta la flecha nativa del sistema: la flecha
 * la dibuja la página con `<Icon name="arrow_drop_down" />`.
 */
const SelectField = forwardRef(function SelectField({ className, children, ...props }, ref) {
  return (
    <select ref={ref} className={className ? `${CLASES_SELECT} ${className}` : CLASES_SELECT} {...props}>
      {children}
    </select>
  );
});

SelectField.displayName = 'SelectField';
export default SelectField;
