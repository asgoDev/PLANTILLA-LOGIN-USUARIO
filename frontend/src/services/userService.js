import api from './api';

export const userService = {
  list: (page = 1, filters = {}) =>
    api.get('/users', { params: { page, ...filters } }),
  getById: (id) => api.get(`/users/${id}`),
  create: (userData) => api.post('/users', userData),
  update: (id, userData) => api.put(`/users/${id}`, userData),
  remove: (id) => api.delete(`/users/${id}`),

  /**
   * Reset administrativo de contraseña (§3.2, S5).
   *
   * `modo: 'temporal'` devuelve `{ passwordTemporal }`, que el servidor entrega una
   * sola vez; `modo: 'enlace'` solo responde 200 con `{}` y exige transporte de
   * correo (`emailEnabled`), por eso la UI deshabilita esa opción con el flag apagado.
   */
  resetPassword: (id, modo) => api.post(`/users/${id}/reset-password`, { modo }),

  /** Revoca todas las sesiones del usuario; el servidor audita `SESSION_REVOKE`. */
  revokeSessions: (id) => api.post(`/users/${id}/revoke-sessions`),
};
