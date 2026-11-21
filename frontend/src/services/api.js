import axios from 'axios';
import { alCerrarSesion, notificarCierreSesion } from './authChannel';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  // La sesión viaja en una cookie HttpOnly: el JS no la lee ni la adjunta.
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Rutas donde un 401 es parte del flujo normal y no debe expulsar al usuario:
 * credenciales incorrectas en el login, logout sin sesión y `/auth/me` sin cookie.
 */
const RUTAS_CON_401_ESPERADO = ['/auth/login', '/auth/logout', '/auth/me'];

const es401Esperado = (url = '') => RUTAS_CON_401_ESPERADO.some((ruta) => url.includes(ruta));

// ── Cierre de sesión en otra pestaña ─────────────────────────────────────────
// El canal solo avisa del cierre: no transporta tokens ni datos de sesión.
// Se limpia el estado local para que ninguna pestaña quede con la sesión abierta.
alCerrarSesion(async () => {
  const { useAuthStore } = await import('../stores/authStore');
  useAuthStore.getState().clearAuth();
  if (window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
});

// ── Interceptor de respuesta: sin tokens, sin refresh, sin cola ──────────────
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const respuesta = error.response;

    // Compuerta de contraseña: el servidor exige el cambio antes de cualquier otra ruta.
    if (respuesta?.status === 403 && respuesta.data?.code === 'PASSWORD_CHANGE_REQUIRED') {
      if (window.location.pathname !== '/cambiar-password') {
        window.location.replace('/cambiar-password');
      }
      return Promise.reject(error);
    }

    // Sesión inexistente o expirada: estado limpio y al login. No se reintenta nada.
    if (respuesta?.status === 401 && !es401Esperado(error.config?.url)) {
      const { useAuthStore } = await import('../stores/authStore');
      useAuthStore.getState().clearAuth();
      notificarCierreSesion();
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }

    return Promise.reject(error);
  }
);

export default api;
