/**
 * Formato de fechas y edades compartido por las páginas.
 *
 * Cada helper replica carácter a carácter el que estaba duplicado en su sitio de
 * origen, incluida la cadena que devuelve cuando no hay fecha: no es la misma en
 * todos los casos (`'—'` para las tablas y modales, `'No especificada'` para el
 * perfil), así que se conserva tal cual por variante.
 *
 * La exportación CSV de auditoría NO usa este módulo: su `toLocaleString('es-VE')`
 * sin opciones produce un formato distinto y el CSV no debe cambiar.
 */

const LOCALIZACION = 'es-VE';

/** Texto que muestran tablas y modales cuando el registro no trae fecha. */
export const FECHA_VACIA = '—';

/**
 * Fecha corta `dd/mm/aaaa` (antes `formatFecha` de `UserDetailModal`).
 *
 * @param {string|number|Date|null|undefined} fecha
 * @returns {string}
 */
export const formatearFechaCorta = (fecha) => {
  if (!fecha) return FECHA_VACIA;
  return new Date(fecha).toLocaleDateString(LOCALIZACION, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

/**
 * Fecha y hora `dd/mm/aaaa, hh:mm:ss` (antes `formatFecha` de las dos pantallas
 * de auditoría).
 *
 * @param {string|number|Date|null|undefined} fecha
 * @returns {string}
 */
export const formatearFechaHora = (fecha) => {
  if (!fecha) return FECHA_VACIA;
  return new Date(fecha).toLocaleString(LOCALIZACION, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
};

/**
 * Fecha larga en texto (`17 de mayo de 1990`) para el perfil. Ante una fecha que
 * `Intl` no puede formatear devuelve el valor original en lugar de romper la vista.
 *
 * @param {string|number|Date|null|undefined} fecha
 * @returns {string}
 */
export const formatearFechaLarga = (fecha) => {
  if (!fecha) return 'No especificada';
  try {
    const date = new Date(fecha);
    return new Intl.DateTimeFormat(LOCALIZACION, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return fecha;
  }
};

/**
 * Edad en años cumplidos a partir de la fecha de nacimiento (antes `calculateAge`
 * del perfil). Devuelve `null` sin fecha, con fecha inválida o con fecha futura.
 *
 * @param {string|number|Date|null|undefined} fecha
 * @returns {number|null}
 */
export const calcularEdad = (fecha) => {
  if (!fecha) return null;
  try {
    const birthDate = new Date(fecha);
    const age = Math.floor(
      (Date.now() - birthDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000)
    );
    return age >= 0 ? age : null;
  } catch {
    return null;
  }
};
