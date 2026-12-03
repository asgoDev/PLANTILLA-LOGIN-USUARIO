import { useState } from 'react';
import ModalShell from '../../components/ui/ModalShell';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import { useModalStore } from '../../stores/modalStore';

/**
 * Modal de confirmación genérico del proyecto.
 *
 * Sustituye a `window.confirm` en las acciones administrativas destructivas o
 * sensibles: mantiene el estilo de la app, no bloquea el hilo y permite explicar el
 * efecto real de la acción antes de ejecutarla.
 *
 * Contrato de `onConfirm`:
 *  - es asíncrono; el modal muestra el estado pendiente mientras corre;
 *  - el DUEÑO de la acción decide qué pasa después (cerrar el modal, abrir otro o
 *    dejarlo abierto para reintentar). Por eso este modal nunca cierra por su cuenta
 *    al terminar.
 *
 * @param {{
 *   titulo?: string,
 *   mensaje: string,
 *   detalle?: string,
 *   etiquetaConfirmar?: string,
 *   etiquetaCancelar?: string,
 *   tono?: 'primary'|'danger',
 *   icono?: string,
 *   onConfirm: () => Promise<void>|void,
 * }} props
 */
export default function ConfirmActionModal({
  titulo = 'Confirmar acción',
  mensaje,
  detalle,
  etiquetaConfirmar = 'Confirmar',
  etiquetaCancelar = 'Cancelar',
  tono = 'primary',
  icono = 'help',
  onConfirm,
}) {
  const [isPending, setIsPending] = useState(false);
  const closeModal = useModalStore((s) => s.closeModal);
  const esPeligrosa = tono === 'danger';

  const cerrar = () => {
    // No se cierra mientras la acción está en vuelo: evita dejar la operación sin
    // confirmación visible. `closeModal` limpia las props, no queda nada en memoria.
    if (isPending) return;
    closeModal();
  };

  const confirmar = async () => {
    if (isPending || typeof onConfirm !== 'function') return;
    setIsPending(true);
    try {
      await onConfirm();
    } catch {
      // Contrato: `onConfirm` DEBE notificar su propio error (toast de la acción dueña).
      // Si un llamador futuro no lo hace, el fallo queda invisible: el modal solo
      // mantiene el estado de espera y permite reintentar.
      // La acción ya notificó el error: el modal sigue abierto para reintentar.
    } finally {
      setIsPending(false);
    }
  };

  return (
    <ModalShell maxWidth="max-w-md" onClose={cerrar}>
      <div className="p-lg space-y-lg text-center">
        <div
          className={`w-16 h-16 mx-auto rounded-full flex items-center justify-center ${esPeligrosa
            ? 'bg-error-container/30 text-error'
            : 'bg-primary/10 text-primary'
            }`}
        >
          <Icon name={icono} size="34px" />
        </div>

        <div className="space-y-2">
          <h2 className="text-title-md font-bold text-on-surface">{titulo}</h2>
          {mensaje && (
            <p className="text-body-sm text-on-surface-variant">{mensaje}</p>
          )}
          {detalle && (
            <p className="text-label-sm text-on-surface-variant bg-surface-container-low border border-outline-variant/20 rounded-lg p-sm">
              {detalle}
            </p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-sm sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={cerrar}
            disabled={isPending}
            className="w-full sm:w-auto"
          >
            {etiquetaCancelar}
          </Button>
          <Button
            type="button"
            variant={esPeligrosa ? 'danger' : 'primary'}
            onClick={confirmar}
            loading={isPending}
            className="w-full sm:w-auto px-lg"
          >
            {etiquetaConfirmar}
          </Button>
        </div>
      </div>
    </ModalShell>
  );
}
