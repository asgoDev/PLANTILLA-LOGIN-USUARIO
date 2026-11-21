import { useEffect, useRef, useState } from 'react';
import ModalShell from '../../components/ui/ModalShell';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import { useModalStore } from '../../stores/modalStore';

/**
 * Contraseña temporal generada por un reset administrativo.
 *
 * Contención del secreto:
 *  - el valor llega como prop desde `UsersPage`, que lo recibe de la respuesta y no lo
 *    guarda en la caché de TanStack Query ni en ningún store persistido;
 *  - vive solo mientras este componente está montado: `closeModal()` limpia las props
 *    y, como el store de modales no se persiste, una recarga no puede reabrirlo;
 *  - no se registra en consola, no se envía a ninguna analítica y no se copia a
 *    `localStorage` ni a la URL.
 *
 * @param {{ password: string, nombreUsuario?: string }} props
 */
export default function TemporaryPasswordModal({ password, nombreUsuario }) {
  const closeModal = useModalStore((s) => s.closeModal);
  const inputRef = useRef(null);
  const [copiada, setCopiada] = useState(false);
  const [errorCopia, setErrorCopia] = useState(false);

  useEffect(() => {
    // Facilita el copiado manual seleccionando el valor al abrir.
    inputRef.current?.select();
  }, []);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopiada(true);
      setErrorCopia(false);
    } catch {
      // Sin permiso de portapapeles (o contexto no seguro) el valor sigue visible.
      setErrorCopia(true);
      inputRef.current?.select();
    }
  };

  if (!password) return null;

  return (
    <ModalShell maxWidth="max-w-md">
      <div className="p-lg space-y-lg">
        <div className="flex items-start justify-between gap-md">
          <div className="flex items-center gap-md">
            <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center">
              <Icon name="key" size="26px" />
            </div>
            <div>
              <h2 className="text-title-md font-bold text-on-surface leading-tight">
                Contraseña temporal
              </h2>
              {nombreUsuario && (
                <p className="text-body-sm text-on-surface-variant">{nombreUsuario}</p>
              )}
            </div>
          </div>
          <button
            onClick={closeModal}
            className="flex-shrink-0 p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-outline-variant/15 transition-colors"
            title="Cerrar"
          >
            <Icon name="close" size="20px" />
          </button>
        </div>

        <div className="rounded-xl border border-primary/20 bg-primary/5 p-md space-y-sm">
          <label
            htmlFor="password-temporal"
            className="block text-label-sm text-on-surface-variant"
          >
            Contraseña generada
          </label>
          <div className="flex items-center gap-sm">
            <input
              id="password-temporal"
              ref={inputRef}
              type="text"
              readOnly
              value={password}
              autoComplete="off"
              spellCheck={false}
              onFocus={(e) => e.target.select()}
              className="flex-1 min-w-0 bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 font-mono text-body-md text-on-surface select-all focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={copiar}
              icon={<Icon name={copiada ? 'check' : 'content_copy'} size="18px" />}
            >
              {copiada ? 'Copiada' : 'Copiar'}
            </Button>
          </div>
          {errorCopia && (
            <p className="text-label-sm text-error flex items-center gap-1">
              <Icon name="info" size="14px" />
              El navegador bloqueó el portapapeles: seleccione la clave y cópiela a mano.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-error-container/40 bg-error-container/20 p-md flex items-start gap-sm">
          <Icon name="warning" size="18px" className="text-error mt-0.5 shrink-0" />
          <p className="text-label-sm text-on-surface-variant">
            Esta contraseña <strong className="text-on-surface">no se volverá a mostrar</strong>.
            Cópiela ahora y entréguesela al usuario por un canal seguro: deberá cambiarla en
            su próximo inicio de sesión. No se guarda en el historial de auditoría ni en los
            registros del sistema.
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          onClick={closeModal}
          icon={<Icon name="check" size="18px" />}
          className="w-full"
        >
          He copiado la contraseña
        </Button>
      </div>
    </ModalShell>
  );
}
