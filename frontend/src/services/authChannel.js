/**
 * authChannel.js — canal entre pestañas para el cierre de sesión.
 *
 * Solo transporta el aviso `LOGOUT`: ni tokens, ni usuario, ni caducidad. La sesión
 * real vive en la cookie HttpOnly, que este módulo nunca lee ni escribe. Su único fin
 * es que cerrar sesión en una pestaña no deje otra pestaña con la UI abierta.
 */

const NOMBRE_CANAL = 'auth-sesion';

/** Único mensaje del canal: cerrar la sesión en todas las pestañas. */
export const MENSAJE_LOGOUT = 'LOGOUT';

let canal = null;

/** Crea el canal una sola vez; devuelve `null` donde no exista soporte. */
const obtenerCanal = () => {
  if (canal) return canal;

  try {
    canal = new BroadcastChannel(NOMBRE_CANAL);
  } catch {
    // Sin BroadcastChannel (Safari < 15.4, ciertos WebViews) las otras pestañas
    // se enteran igual en su siguiente petición: el servidor ya revocó la sesión.
    canal = null;
  }

  return canal;
};

/** Avisa a las demás pestañas de que la sesión se cerró. */
export const notificarCierreSesion = () => {
  obtenerCanal()?.postMessage({ type: MENSAJE_LOGOUT });
};

/**
 * Escucha el cierre de sesión de otras pestañas.
 *
 * @param {() => void} manejador se ejecuta solo con el aviso de cierre
 * @returns {() => void} función para dejar de escuchar
 */
export const alCerrarSesion = (manejador) => {
  const activo = obtenerCanal();
  if (!activo || typeof manejador !== 'function') return () => {};

  activo.onmessage = (evento) => {
    if (evento.data?.type === MENSAJE_LOGOUT) manejador();
  };

  return () => {
    activo.onmessage = null;
  };
};
