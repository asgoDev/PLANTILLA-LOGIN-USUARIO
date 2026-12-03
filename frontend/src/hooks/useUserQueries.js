import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { userService } from '../services/userService';

export function useUsers(page, filters = {}) {
  return useQuery({
    queryKey: ['users', 'list', { page, ...filters }],
    // Retorna el envelope completo { data: [], pagination: {} } para acceder a paginación
    queryFn: () => userService.list(page, filters).then((res) => res.data),
  });
}

export function useUserById(id) {
  return useQuery({
    queryKey: ['users', 'detail', id],
    // Unwrap del envelope: el objeto usuario viene en res.data.data
    queryFn: () => userService.getById(id).then((res) => res.data.data),
    enabled: !!id,
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userData) => userService.create(userData).then((res) => res.data.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => userService.update(id, data).then((res) => res.data.data),
    onSuccess: (updatedUser) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      // DTOs siempre usan 'id' (no '_id')
      queryClient.invalidateQueries({ queryKey: ['users', 'detail', updatedUser.id] });
    },
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => userService.remove(id).then((res) => res.data.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

/**
 * Revocación de todas las sesiones de un usuario (S5).
 *
 * Invalida la lista y el detalle porque el cambio de estado de sesión no altera el
 * DTO pero sí lo que el administrador acaba de provocar, y la auditoría porque el
 * servidor registra `SESSION_REVOKE` en la misma operación.
 */
export function useRevokeUserSessions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => userService.revokeSessions(id).then((res) => res.data),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['users', 'detail', id] });
      queryClient.invalidateQueries({ queryKey: ['auditoria'] });
    },
  });
}

/**
 * Consultas afectadas por un reset administrativo de contraseña.
 *
 * El reset no se hace con `useMutation` a propósito: la contraseña temporal que
 * devuelve el servidor no debe quedar retenida en la caché de mutaciones. La llama
 * `UsersPage` y entrega el valor directamente al modal de un solo uso.
 */
export function useInvalidarTrasReset() {
  const queryClient = useQueryClient();
  return (id) => {
    queryClient.invalidateQueries({ queryKey: ['users'] });
    if (id) queryClient.invalidateQueries({ queryKey: ['users', 'detail', id] });
    queryClient.invalidateQueries({ queryKey: ['auditoria'] });
  };
}

/**
 * Reset administrativo de contraseña (§3.2, S5): devuelve una **acción async plana**,
 * no el objeto de `useMutation`.
 *
 * Motivo: es el único flujo que devuelve un secreto —la contraseña temporal— y ese
 * valor no debe quedar retenido en la caché de mutaciones (ni en sus devtools). Por
 * eso `useMutation` está descartado aquí a propósito (ver también
 * `useInvalidarTrasReset`). Encadena el servicio y la invalidación para que la página
 * no conozca `services/`, y devuelve el envelope tal cual para que `UsersPage`
 * extraiga el secreto y lo entregue en el acto al modal de un solo uso.
 *
 * No confundir con `useResetPassword` (`useAuthQueries`): ese sí es una mutación porque
 * restablece la contraseña propia desde el enlace de un solo uso y no devuelve secreto
 * alguno.
 */
export function useResetAdminPassword() {
  const invalidarTrasReset = useInvalidarTrasReset();
  return async (id, modo) => {
    const respuesta = await userService.resetPassword(id, modo);
    invalidarTrasReset(id);
    return respuesta;
  };
}
