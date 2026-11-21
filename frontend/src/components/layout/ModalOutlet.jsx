import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useModalStore } from '../../stores/modalStore';
import UserDetailModal from '../../pages/Users/UserDetailModal';
import ConfirmActionModal from '../../pages/Users/ConfirmActionModal';
import ResetPasswordModal from '../../pages/Users/ResetPasswordModal';
import TemporaryPasswordModal from '../../pages/Users/TemporaryPasswordModal';
import AuditoriaDetailModal from '../../pages/Auditoria/AuditoriaDetailModal';

const MODAL_REGISTRY = {
  userDetail: UserDetailModal,
  auditoriaDetail: AuditoriaDetailModal,
  confirmAction: ConfirmActionModal,
  resetPassword: ResetPasswordModal,
  passwordTemporal: TemporaryPasswordModal,
};

/**
 * Componente Outlet montado a nivel de layout principal.
 * Renderiza el modal activo vía Portal directamente en document.body.
 */
export default function ModalOutlet() {
  const modalType = useModalStore((s) => s.modalType);
  const modalProps = useModalStore((s) => s.modalProps);

  // Al abandonar el layout se descarta el modal activo. Es lo que impide que un
  // secreto de un solo uso (la contraseña temporal de un reset) sobreviva a la
  // navegación y vuelva a mostrarse al regresar.
  useEffect(() => () => useModalStore.getState().closeModal(), []);

  if (!modalType) return null;

  const ModalComponent = MODAL_REGISTRY[modalType];
  if (!ModalComponent) return null;

  return createPortal(
    <ModalComponent {...modalProps} />,
    document.body
  );
}
