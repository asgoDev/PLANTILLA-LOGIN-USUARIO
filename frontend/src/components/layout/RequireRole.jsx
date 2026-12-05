import { useEffect } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../stores/authStore';

/**
 * Roles con acceso a las secciones de administración.
 * Fuente única: la consumen esta guarda y la navegación lateral (`Sidebar`), así
 * que un cambio de roles no puede dejar la ruta y el menú en desacuerdo.
 */
export const ROLES_ADMIN = ['admin'];

/**
 * Guarda de ruta por rol.
 * Con un rol autorizado renderiza la ruta anidada; si no, avisa una sola vez y
 * redirige al inicio. El aviso vive en un efecto para no dispararse en el render
 * ni duplicarse bajo StrictMode, y la guarda corre antes de que la página se monte.
 */
export default function RequireRole({ roles = ROLES_ADMIN }) {
  const currentUser = useAuthStore((s) => s.user);
  const autorizado = !!currentUser && roles.includes(currentUser.role);

  useEffect(() => {
    if (!autorizado) {
      toast.error('No tiene permisos para acceder a esta sección.');
    }
  }, [autorizado]);

  if (!autorizado) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
