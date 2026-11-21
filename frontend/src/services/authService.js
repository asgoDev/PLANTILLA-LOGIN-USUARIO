import api from './api';

/**
 * Capacidades públicas del servidor: `GET /auth/capabilities` (§3.2).
 *
 * `emailEnabled` decide si existe transporte de correo (y por tanto si el alta por
 * invitación y el reset por enlace están disponibles); `recoveryEnabled` decide si
 * `forgot-password`/`reset-password` están montados. Se derivan del flag del servidor,
 * nunca de una variable de build (R-32).
 */
export const authService = {
  login: (identifier, password) =>
    api.post('/auth/login', { identifier, password }),
  // La cookie de sesión viaja sola: no hay token que enviar en el cuerpo ni en cabeceras.
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
  capabilities: () => api.get('/auth/capabilities'),

  /**
   * Recuperación autoservicio.
   *
   * Estas dos rutas SOLO existen cuando `recoveryEnabled` es `true`: el servidor las
   * monta condicionalmente y con el flag apagado responden 404. La UI nunca las llama
   * fuera de esa compuerta (ver `useCapabilities` y las páginas `/recuperar` y
   * `/restablecer`), de modo que ningún clic puede acabar en un 404 evitable.
   */
  forgotPassword: ({ email }) => api.post('/auth/forgot-password', { email }),
  resetPassword: ({ token, newPassword }) =>
    api.post('/auth/reset-password', { token, newPassword }),
};
