import { useEffect, useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import { useModalStore } from '../../stores/modalStore';
import {
  useUsers,
  useDeleteUser,
  useUpdateUser,
  useRevokeUserSessions,
  useInvalidarTrasReset,
} from '../../hooks/useUserQueries';
import { useCapabilities } from '../../hooks/useAuthQueries';
import { userService } from '../../services/userService';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import Avatar from '../../components/ui/Avatar';
import toast from 'react-hot-toast';

export default function UsersPage() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const openModal = useModalStore((s) => s.openModal);
  const closeModal = useModalStore((s) => s.closeModal);

  // Capacidades del servidor: `emailEnabled` habilita el reset por enlace y el alta
  // por invitación. Con el flag apagado todo se comporta como antes (fail-closed).
  const { capabilities } = useCapabilities();
  const revokeSessionsMutation = useRevokeUserSessions();
  const invalidarTrasReset = useInvalidarTrasReset();

  // La contraseña temporal solo vive mientras esta página está en pantalla: al salir
  // se descarta el modal para que no pueda volver a mostrarse al regresar.
  useEffect(
    () => () => {
      const { modalType, closeModal: cerrar } = useModalStore.getState();
      if (modalType === 'passwordTemporal') cerrar();
    },
    [],
  );

  if (!currentUser || currentUser.role !== 'admin') {
    toast.error('No tiene permisos para acceder a esta sección.');
    return <Navigate to="/" replace />;
  }

  const [roleFilter, setRoleFilter] = useState('');
  const [estadoFilter, setEstadoFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const filters = {};
  if (roleFilter) filters.role = roleFilter;
  if (estadoFilter) filters.estado = estadoFilter;

  const { data, isLoading } = useUsers(currentPage, filters);
  // El envelope retorna { data: [], pagination: {} }
  const users = data?.data || [];
  const pagination = data?.pagination || { total: 0, page: 1, pages: 1 };

  const deleteUserMutation = useDeleteUser();
  const updateUserMutation = useUpdateUser();

  const isAdmin = currentUser?.role === 'admin';

  // Filtrar localmente por búsqueda de texto (nombre, apellido, cédula, email)
  const filteredUsers = users.filter((user) => {
    const term = searchQuery.toLowerCase().trim();
    if (!term) return true;

    const fullName = `${user.nombre} ${user.apellido}`.toLowerCase();
    const email = (user.email || '').toLowerCase();
    const cedula = (user.cedula || '').toLowerCase();

    return fullName.includes(term) || email.includes(term) || cedula.includes(term);
  });

  const handlePageChange = (page) => {
    if (page >= 1 && page <= pagination.pages) {
      setCurrentPage(page);
    }
  };

  // Toggle del estado de un usuario (activar / desactivar)
  const handleToggleEstado = async (user) => {
    if (!isAdmin) return;

    if (user.id === currentUser.id) {
      toast.error('No puede modificar el estado de su propia cuenta.');
      return;
    }

    const nuevoEstado = user.estado === 'activo' ? 'inactivo' : 'activo';
    const actionLabel = nuevoEstado === 'activo' ? 'activar' : 'desactivar';

    if (!window.confirm(`¿Está seguro de que desea ${actionLabel} a este usuario?`)) {
      return;
    }

    try {
      if (nuevoEstado === 'inactivo') {
        // El endpoint DELETE desactiva al usuario
        await deleteUserMutation.mutateAsync(user.id);
        toast.success('Usuario desactivado exitosamente.');
      } else {
        // Para activar, usamos PUT
        await updateUserMutation.mutateAsync({ id: user.id, data: { estado: 'activo' } });
        toast.success('Usuario activado exitosamente.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || `Error al ${actionLabel} al usuario.`);
    }
  };

  // ── Reset administrativo de contraseña ────────────────────────────────────────
  // La confirmación y el modo viven en `ResetPasswordModal`; el secreto temporal
  // nunca entra en la caché de consultas ni en un store persistido.
  const abrirResetPassword = (user) => {
    openModal('resetPassword', {
      user,
      emailEnabled: capabilities.emailEnabled === true,
      onConfirm: (modo) => ejecutarResetPassword(user, modo),
    });
  };

  const ejecutarResetPassword = async (user, modo) => {
    try {
      const { data: envelope } = await userService.resetPassword(user.id, modo);
      invalidarTrasReset(user.id);

      if (modo === 'enlace') {
        closeModal();
        toast.success('Enlace de restablecimiento enviado al correo del usuario.');
        return;
      }

      const passwordTemporal = envelope?.data?.passwordTemporal;

      if (!passwordTemporal) {
        closeModal();
        toast.error('El servidor no devolvió la contraseña temporal. Revise la auditoría del reset.');
        return;
      }

      // Se reemplaza el modal de confirmación por el de un solo uso. El valor solo
      // viaja a las props del modal: no se registra, no se guarda y no se prefetchea.
      openModal('passwordTemporal', {
        password: passwordTemporal,
        nombreUsuario: `${user.nombre} ${user.apellido}`.trim(),
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'No se pudo restablecer la contraseña.');
      // El modal de confirmación queda abierto para reintentar.
      throw err;
    }
  };

  // ── Revocación de sesiones ───────────────────────────────────────────────────
  const abrirRevocarSesiones = (user) => {
    const esPropia = user.id === currentUser.id;

    openModal('confirmAction', {
      titulo: 'Revocar sesiones',
      mensaje: `¿Desea cerrar todas las sesiones activas de ${user.nombre} ${user.apellido}?`,
      detalle: esPropia
        ? 'Se cerrará también su propia sesión: tendrá que iniciar sesión de nuevo.'
        : 'El usuario tendrá que iniciar sesión de nuevo en cualquier dispositivo. La acción queda registrada en la auditoría.',
      etiquetaConfirmar: 'Revocar sesiones',
      tono: 'danger',
      icono: 'logout',
      onConfirm: async () => {
        try {
          await revokeSessionsMutation.mutateAsync(user.id);
          closeModal();
          toast.success('Sesiones revocadas exitosamente.');
        } catch (err) {
          toast.error(err.response?.data?.message || 'No se pudieron revocar las sesiones.');
          throw err;
        }
      },
    });
  };

  // Badge estético para Roles
  const renderRoleBadge = (role) => {
    const styles = {
      admin: 'uppercase bg-primary/10 text-primary border-primary/20',
      usuario: 'uppercase bg-surface-container/60 text-on-surface border-outline-variant/10',
    };

    return (
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${styles[role] || ''}`}>
        {role}
      </span>
    );
  };

  // Badge estético para Estado
  const renderEstadoBadge = (estado) => {
    const isActivo = estado === 'activo';
    return (
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${isActivo
          ? 'bg-primary/10 text-primary border-primary/20'
          : 'bg-error-container/30 text-error border-error-container/40'
          }`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${isActivo ? 'bg-primary' : 'bg-error'}`} />
        {isActivo ? 'Activo' : 'Inactivo'}
      </span>
    );
  };

  return (
    <div className="space-y-lg animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-md">
        <div>
          <h2 className="text-headline-lg font-headline-lg text-primary">Gestión de Usuarios</h2>
          <p className="text-body-sm text-on-surface-variant">
            Administración y control de accesos al sistema institucional.
          </p>
        </div>

        {isAdmin && (
          <Button
            onClick={() => navigate('/usuarios/nuevo')}
            icon={<Icon name="person_add" size="20px" />}
            className="shadow-sm active:scale-95 transition-all self-start md:self-auto"
          >
            Nuevo Usuario
          </Button>
        )}
      </div>

      {/* Tarjeta de Filtros y Búsqueda */}
      <div className="bg-surface-container-lowest rounded-xl p-md border border-outline-variant/10 shadow-sm space-y-md">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-md">
          {/* Búsqueda */}
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-outline">
              <Icon name="search" size="20px" />
            </span>
            <input
              type="text"
              placeholder="Buscar por nombre, cédula o correo..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg pl-10 pr-4 py-2 text-body-sm font-montserrat focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
            />
          </div>

          {/* Filtro por Rol */}
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none">
              <Icon name="badge" size="20px" />
            </span>
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg pl-10 pr-4 py-2 text-body-sm font-montserrat focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all appearance-none cursor-pointer"
            >
              <option value="">Todos los Roles</option>
              <option value="admin">Administrador</option>
              <option value="usuario">Usuario</option>
            </select>
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none">
              <Icon name="arrow_drop_down" />
            </span>
          </div>

          {/* Filtro por Estado */}
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none">
              <Icon name="toggle_on" size="20px" />
            </span>
            <select
              value={estadoFilter}
              onChange={(e) => {
                setEstadoFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg pl-10 pr-4 py-2 text-body-sm font-montserrat focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all appearance-none cursor-pointer"
            >
              <option value="">Todos los Estados</option>
              <option value="activo">Activos</option>
              <option value="inactivo">Inactivos</option>
            </select>
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none">
              <Icon name="arrow_drop_down" />
            </span>
          </div>
        </div>
      </div>

      {/* Tabla de Resultados */}
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/10 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          {isLoading ? (
            <div className="p-xl flex flex-col items-center justify-center space-y-md">
              <div className="w-12 h-12 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
              <p className="text-body-sm text-on-surface-variant font-medium">Cargando lista de usuarios...</p>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="p-xl flex flex-col items-center justify-center space-y-sm text-center">
              <div className="w-16 h-16 rounded-full bg-outline-variant/10 text-outline flex items-center justify-center">
                <Icon name="group_off" size="36px" />
              </div>
              <h3 className="text-label-lg font-bold text-on-surface">No se encontraron usuarios</h3>
              <p className="text-body-sm text-on-surface-variant max-w-sm">
                No hay usuarios registrados con los criterios seleccionados en este momento.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant/20 text-on-surface-variant font-label-lg text-xs uppercase tracking-wider">
                  <th className="py-md px-lg">Usuario</th>
                  <th className="py-md px-lg">Cédula</th>
                  <th className="py-md px-lg">Rol</th>
                  <th className="py-md px-lg">Estado</th>
                  {isAdmin && <th className="py-md px-lg text-right">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10 text-body-sm text-on-surface">
                {filteredUsers.map((user) => {
                  const fullName = `${user.nombre} ${user.apellido}`;
                  return (
                    <tr
                      key={user.id}
                      onClick={() =>
                        openModal('userDetail', {
                          user,
                          currentUserId: currentUser.id,
                          onToggleEstado: async (u) => {
                            await handleToggleEstado(u);
                            closeModal();
                          },
                          isTogglePending:
                            deleteUserMutation.isPending || updateUserMutation.isPending,
                        })
                      }
                      className="hover:bg-primary-container/5 transition-colors cursor-pointer group"
                      title="Ver detalle"
                    >
                      <td className="py-md px-lg flex items-center gap-sm">
                        <Avatar name={fullName} size="md" />
                        <div>
                          <p className="font-bold text-primary">{fullName}</p>
                          <p className="text-xs text-on-surface-variant">{user.email}</p>
                        </div>
                      </td>
                      <td className="py-md px-lg font-medium text-on-surface">{user.cedula}</td>
                      <td className="py-md px-lg">{renderRoleBadge(user.role)}</td>
                      <td className="py-md px-lg">{renderEstadoBadge(user.estado)}</td>
                      {isAdmin && (
                        <td className="py-md px-lg text-right">
                          <div className="inline-flex items-center gap-xs justify-end">
                            {/* Botón Editar */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/usuarios/${user.id}`);
                              }}
                              className="p-1.5 rounded-lg border border-outline-variant/20 text-on-surface-variant hover:text-primary hover:border-primary/30 hover:bg-primary/5 transition-all cursor-pointer active:scale-95"
                              title="Editar usuario"
                            >
                              <Icon name="edit" size="18px" />
                            </button>

                            {/* Botón Restablecer contraseña */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                abrirResetPassword(user);
                              }}
                              disabled={user.id === currentUser.id}
                              className="p-1.5 rounded-lg border border-outline-variant/20 text-on-surface-variant hover:text-primary hover:border-primary/30 hover:bg-primary/5 transition-all cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                              title={
                                user.id === currentUser.id
                                  ? 'Para su propia cuenta use Mi Perfil'
                                  : 'Restablecer contraseña'
                              }
                            >
                              <Icon name="lock_reset" size="18px" />
                            </button>

                            {/* Botón Revocar sesiones */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                abrirRevocarSesiones(user);
                              }}
                              disabled={revokeSessionsMutation.isPending}
                              className="p-1.5 rounded-lg border border-outline-variant/20 text-on-surface-variant hover:text-error hover:border-error/30 hover:bg-error/5 transition-all cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                              title="Revocar sesiones"
                            >
                              <Icon name="logout" size="18px" />
                            </button>

                            {/* Botón Activar / Desactivar */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleEstado(user);
                              }}
                              disabled={user.id === currentUser.id || deleteUserMutation.isPending || updateUserMutation.isPending}
                              className={`p-1.5 rounded-lg border transition-all cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${
                                user.estado === 'activo'
                                  ? 'border-error/20 text-error hover:bg-error/5'
                                  : 'border-primary/20 text-primary hover:bg-primary/5'
                              }`}
                              title={user.estado === 'activo' ? 'Desactivar Cuenta' : 'Activar Cuenta'}
                            >
                              <Icon name={user.estado === 'activo' ? 'block' : 'check_circle'} size="18px" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Paginación */}
        {!isLoading && pagination.pages > 1 && (
          <div className="bg-surface-container-low px-lg py-sm border-t border-outline-variant/20 flex items-center justify-between">
            <span className="text-label-sm text-on-surface-variant font-medium">
              Página {pagination.page} de {pagination.pages} (Total: {pagination.total} usuarios)
            </span>
            <div className="flex gap-xs">
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === 1}
                onClick={() => handlePageChange(currentPage - 1)}
                icon={<Icon name="chevron_left" size="18px" />}
              >
                Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === pagination.pages}
                onClick={() => handlePageChange(currentPage + 1)}
                icon={<Icon name="chevron_right" size="18px" />}
                iconPosition="right"
              >
                Siguiente
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
