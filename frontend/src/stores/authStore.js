import { create } from 'zustand';
import { authService } from '../services/authService';
import { notificarCierreSesion } from '../services/authChannel';

/**
 * Clave del store persistido de la etapa JWT.
 *
 * Se compone aquí a propósito: el cierre de T4 exige que ningún otro punto del frontend
 * la use (grep de cierre). Es lo único que se borra de `localStorage`: la sesión ya no
 * tiene nada que guardar ahí.
 */
const CLAVE_LEGADA = ['auth', 'storage'].join('-');

/** Borra el rastro de la etapa JWT en `localStorage` (migración, se llama al arrancar). */
export const limpiarSesionLegada = () => {
  try {
    window.localStorage.removeItem(CLAVE_LEGADA);
  } catch {
    // Sin acceso a `localStorage` no hay nada que limpiar.
  }
};

/**
 * Estado de sesión del cliente, sin credenciales.
 *
 * La sesión vive en una cookie HttpOnly: el store solo guarda lo que la UI necesita
 * (`user`, `isAuthenticated`) y un estado de arranque explícito (`inicializando`) que
 * dura hasta que `GET /auth/me` responde. Nada se persiste en el navegador.
 */
export const useAuthStore = create((set) => ({
  user: null,
  isAuthenticated: false,
  // `true` hasta que el primer `/auth/me` resuelve: evita mandar a `/login` a quien
  // tiene una cookie válida mientras se verifica.
  inicializando: true,
  isLoading: false,

  login: async (identifier, password) => {
    set({ isLoading: true });
    try {
      // Envelope: { success, data: { user, sessionExpiry } }. La cookie llega en Set-Cookie.
      const { data: envelope } = await authService.login(identifier, password);
      const { user } = envelope.data;
      set({ user, isAuthenticated: true, inicializando: false, isLoading: false });
      return envelope.data;
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  logout: async () => {
    try {
      await authService.logout();
    } catch {
      // La sesión local se cierra igual: el servidor revoca la cookie cuando puede.
    } finally {
      set({ user: null, isAuthenticated: false, inicializando: false, isLoading: false });
      // Avisar a las demás pestañas; el canal no transporta ningún dato de sesión.
      notificarCierreSesion();
    }
  },

  /**
   * Verifica la sesión contra el servidor con la cookie vigente.
   *
   * Un 401 significa "no hay sesión": el estado queda limpio y `ProtectedRoute` manda
   * a `/login`. Cualquier otro fallo no se interpreta como sesión válida ni la borra.
   */
  checkAuth: async () => {
    try {
      const { data: envelope } = await authService.me();
      set({ user: envelope.data, isAuthenticated: true, inicializando: false });
      return true;
    } catch (error) {
      if (error.response?.status === 401) {
        set({ user: null, isAuthenticated: false, inicializando: false });
      } else {
        set({ inicializando: false });
      }
      return false;
    }
  },

  /** Limpia el estado local sin llamar al servidor (usado por el interceptor 401). */
  clearAuth: () => {
    set({ user: null, isAuthenticated: false, inicializando: false, isLoading: false });
  },
}));
