import { useUiStore } from '../../stores/uiStore';
import { siteConfig } from '../../config/site.config';
import Icon from './Icon';

/**
 * Selector de tema de la interfaz.
 *
 * Usa un `<select>` nativo a propósito: es accesible por teclado sin lógica
 * extra (Tab para llegar, flechas/Enter para elegir) y no necesita estado de
 * apertura ni cierre por click-fuera. Las opciones salen de `siteConfig.themes`,
 * la lista canónica; el store valida el valor y lo persiste en `ui-storage`.
 */
export default function ThemeSelector({ className = '' }) {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);

  return (
    <div className={`flex items-center gap-xs ${className}`}>
      <label
        htmlFor="selector-tema"
        className="flex items-center gap-xs text-label-sm font-label-sm text-on-surface-variant cursor-pointer"
      >
        <Icon name="palette" size="20px" />
        <span className="hidden md:inline">Tema</span>
      </label>

      <select
        id="selector-tema"
        value={theme}
        onChange={(event) => setTheme(event.target.value)}
        className="
          bg-surface-container-lowest text-on-surface text-label-sm font-label-sm
          border border-outline-variant rounded-lg px-2 py-1 cursor-pointer
          transition-colors hover:border-primary
          focus:outline-none focus:ring-2 focus:ring-primary/60 focus:border-primary
        "
      >
        {siteConfig.themes.map((tema) => (
          <option key={tema.id} value={tema.id}>
            {tema.label}
          </option>
        ))}
      </select>
    </div>
  );
}
