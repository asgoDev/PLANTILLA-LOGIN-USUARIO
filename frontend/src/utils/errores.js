/**
 * Extracción del mensaje de error del contrato (`{ message }` en el cuerpo).
 *
 * Solo extrae el mensaje: el texto de respaldo lo decide cada sitio, porque hoy
 * difieren y unificarlos cambiaría lo que ve el usuario. Tampoco decide el efecto
 * (toast, `setError`, revalidación): eso queda en la página.
 *
 * Los mapeos de error de dominio que traducen códigos del contrato no usan este
 * helper a propósito (login, perfil y restablecimiento de contraseña).
 */

/**
 * @param {{ response?: { data?: { message?: string } } }} err Error de Axios.
 * @param {string} mensajeDeRespaldo Texto propio del sitio si el servidor no manda uno.
 * @returns {string}
 */
export const extraerMensajeDeError = (err, mensajeDeRespaldo) =>
  err.response?.data?.message || mensajeDeRespaldo;
