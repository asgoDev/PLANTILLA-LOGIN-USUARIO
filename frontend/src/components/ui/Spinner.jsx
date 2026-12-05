/**
 * Indicador de carga de página.
 *
 * Absorbe el círculo giratorio que estaba dibujado a mano en las tablas de
 * Usuarios y Auditoría. Sólo existe una variante porque sólo hay una cadena
 * carácter-idéntica compartida por más de un sitio:
 *
 *   `w-12 h-12 rounded-full border-4 border-primary/20 border-t-primary animate-spin`
 *
 * Los otros tres indicadores del frontend difieren y siguen inline:
 *
 * - `ProfilePage` (carga de perfil): `border-primary` + `border-t-transparent`,
 *   y el color no se puede sobrescribir por `className` sin depender del orden
 *   de la hoja de estilos de Tailwind.
 * - `ProfilePage` (botón de foto): `w-4 h-4 border-2`, tamaño y grosor distintos.
 * - `App.jsx` (arranque): `w-16 h-16` con tres lados transparentes.
 */
export default function Spinner() {
  return (
    <div className="w-12 h-12 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
  );
}
