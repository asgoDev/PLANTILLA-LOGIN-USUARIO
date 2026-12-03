import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { siteConfig } from '../config/site.config';

// Lista canónica de temas válidos: los `id` de siteConfig.themes.
const TEMAS_VALIDOS = siteConfig.themes.map((tema) => tema.id);

/**
 * Normaliza un tema. Un `ui-storage` editado a mano (o viejo) puede traer un id
 * que ya no existe; sin esta validación `data-theme` quedaría apuntando a un
 * bloque inexistente y la app caería en la paleta roja de `:root` en vez del
 * tema por defecto.
 */
export const normalizarTema = (tema) =>
  TEMAS_VALIDOS.includes(tema) ? tema : siteConfig.defaultTheme;

export const useUiStore = create(
  persist(
    (set) => ({
      sidebarOpen: false,
      setSidebarOpen: (open) => set({ sidebarOpen: open }),
      toggleSidebar: () =>
        set((state) => ({ sidebarOpen: !state.sidebarOpen })),

      theme: siteConfig.defaultTheme,
      setTheme: (theme) => set({ theme: normalizarTema(theme) }),
    }),
    {
      name: 'ui-storage',
      partialize: (state) => ({
        theme: state.theme,
      }),
      // Al rehidratar, el tema guardado pasa por la misma validación que
      // `setTheme`, así el estado del store nunca queda con un id inválido.
      merge: (persisted, current) => ({
        ...current,
        ...persisted,
        theme: normalizarTema(persisted?.theme),
      }),
    }
  )
);
