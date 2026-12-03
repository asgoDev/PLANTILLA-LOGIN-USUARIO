import api from './api';

export const authService = {
  login: (identifier, password) =>
    api.post('/auth/login', { identifier, password }),
  // La cookie de sesión viaja sola: no hay token que enviar en el cuerpo ni en cabeceras.
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
};
