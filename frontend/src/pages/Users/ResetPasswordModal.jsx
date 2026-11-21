import { useState } from 'react';
import ModalShell from '../../components/ui/ModalShell';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import { useModalStore } from '../../stores/modalStore';

const MODOS = [
  {
    valor: 'temporal',
    titulo: 'Contraseña temporal',
    descripcion:
      'El sistema genera una contraseña de un solo uso y la muestra una única vez. El usuario deberá cambiarla en el próximo inicio de sesión.',
    icono: 'key',
    requiereEmail: false,
  },
  {
    valor: 'enlace',
    titulo: 'Enlace por correo',
    descripcion:
      'Se envía al usuario un enlace de un solo uso para que defina su propia contraseña.',
    icono: 'mail',
    requiereEmail: true,
  },
];

/**
 * Confirmación del reset administrativo de contraseña.
 *
 * El modo `enlace` depende del transporte de correo (`capabilities.emailEnabled`):
 * con el flag apagado la opción queda deshabilitada y explicada, en lugar de enviar
 * la petición que respondería 409 `EMAIL_NOT_CONFIGURED`.
 *
 * El DUEÑO de la acción decide el siguiente paso: `onConfirm` resuelve y `UsersPage`
 * cierra este modal (modo `enlace`) o lo reemplaza por el de la contraseña temporal.
 *
 * @param {{
 *   user: object,
 *   emailEnabled: boolean,
 *   onConfirm: (modo: 'temporal'|'enlace') => Promise<void>,
 * }} props
 */
export default function ResetPasswordModal({ user, emailEnabled = false, onConfirm }) {
  const closeModal = useModalStore((s) => s.closeModal);
  const [modo, setModo] = useState('temporal');
  const [isPending, setIsPending] = useState(false);

  const nombre = user ? `${user.nombre} ${user.apellido}`.trim() : 'el usuario';

  const cerrar = () => {
    if (isPending) return;
    closeModal();
  };

  const confirmar = async () => {
    if (isPending || typeof onConfirm !== 'function') return;
    setIsPending(true);
    try {
      await onConfirm(modo);
    } catch {
      // La acción ya notificó el error; el modal sigue abierto para reintentar.
    } finally {
      setIsPending(false);
    }
  };

  return (
    <ModalShell maxWidth="max-w-lg" onClose={cerrar}>
      <div className="flex items-start justify-between gap-md p-lg border-b border-outline-variant/15">
        <div className="flex items-center gap-md">
          <div className="w-11 h-11 rounded-full bg-primary/10 text-primary flex items-center justify-center">
            <Icon name="lock_reset" size="24px" />
          </div>
          <div>
            <h2 className="text-title-md font-bold text-on-surface leading-tight">
              Restablecer contraseña
            </h2>
            <p className="text-body-sm text-on-surface-variant">{nombre}</p>
          </div>
        </div>
        <button
          onClick={cerrar}
          disabled={isPending}
          className="flex-shrink-0 p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-outline-variant/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          title="Cerrar"
        >
          <Icon name="close" size="20px" />
        </button>
      </div>

      <div className="p-lg space-y-md">
        <p className="text-body-sm text-on-surface-variant">
          Elija cómo se entregarán las nuevas credenciales. Por seguridad, el reset
          revoca todas las sesiones activas del usuario.
        </p>

        <div className="space-y-sm">
          {MODOS.map((opcion) => {
            const deshabilitado = opcion.requiereEmail && !emailEnabled;
            const activo = modo === opcion.valor;

            return (
              <label
                key={opcion.valor}
                className={`flex items-start gap-md p-md rounded-xl border transition-all ${
                  deshabilitado
                    ? 'border-outline-variant/20 bg-surface-container-low/60 opacity-60 cursor-not-allowed'
                    : activo
                      ? 'border-primary/40 bg-primary/5 cursor-pointer'
                      : 'border-outline-variant/30 bg-surface-container-lowest hover:border-outline cursor-pointer'
                }`}
              >
                <input
                  type="radio"
                  name="modo-reset"
                  value={opcion.valor}
                  checked={activo}
                  disabled={deshabilitado || isPending}
                  onChange={() => setModo(opcion.valor)}
                  className="mt-1 accent-primary"
                />
                <span className="flex-1">
                  <span className="flex items-center gap-xs text-label-lg font-semibold text-on-surface">
                    <Icon name={opcion.icono} size="18px" className="text-primary" />
                    {opcion.titulo}
                  </span>
                  <span className="block text-label-sm text-on-surface-variant mt-0.5">
                    {opcion.descripcion}
                  </span>
                  {deshabilitado && (
                    <span className="flex items-center gap-1 text-label-sm text-error mt-1">
                      <Icon name="info" size="14px" />
                      Requiere transporte de correo configurado en el servidor.
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="p-lg border-t border-outline-variant/15 flex flex-col sm:flex-row items-center justify-end gap-sm">
        <Button
          type="button"
          variant="outline"
          onClick={cerrar}
          disabled={isPending}
          className="w-full sm:w-auto"
        >
          Cancelar
        </Button>
        <Button
          type="button"
          onClick={confirmar}
          loading={isPending}
          icon={<Icon name="lock_reset" size="18px" />}
          className="w-full sm:w-auto px-lg"
        >
          Restablecer
        </Button>
      </div>
    </ModalShell>
  );
}
