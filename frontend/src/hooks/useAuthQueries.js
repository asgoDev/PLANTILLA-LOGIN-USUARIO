import { useQuery, useMutation } from '@tanstack/react-query';
import { authService } from '../services/authService';

/**
 * Capacidades asumidas mientras el servidor no responde o si la consulta falla.
 *
 * El valor por defecto es cerrado a propósito (R-32): si no hay confirmación, la UI
 * esconde las prestaciones en lugar de ofrecer un botón que llamaría a un 404.
 */
export const CAPACIDADES_POR_DEFECTO = Object.freeze({
  emailEnabled: false,
  recoveryEnabled: false,
});

/**
 * Capacidades publicadas por `GET /auth/capabilities` (§3.2).
 *
 * Una sola consulta para toda la app, con clave estable para poder invalidarla si el
 * operador cambia el flag. `retry: 0` porque la respuesta es informativa y el fallo
 * ya se resuelve con el valor cerrado.
 */
export function useCapabilities() {
  const consulta = useQuery({
    queryKey: ['auth', 'capabilities'],
    queryFn: () =>
      authService
        .capabilities()
        .then((res) => res.data?.data ?? CAPACIDADES_POR_DEFECTO),
    staleTime: 10 * 60 * 1000,
    retry: 0,
    placeholderData: CAPACIDADES_POR_DEFECTO,
  });

  return {
    capabilities: consulta.data ?? CAPACIDADES_POR_DEFECTO,
    isLoading: consulta.isPending,
  };
}

/**
 * Solicitud de enlace de recuperación: `POST /auth/forgot-password` (§3.2).
 *
 * Sin invalidación: quien la ejecuta no está autenticado y ninguna consulta de la
 * caché depende de una solicitud de recuperación. La página decide qué hacer con el
 * error (el 429 se muestra y el resto conserva la respuesta genérica).
 */
export function useForgotPassword() {
  return useMutation({
    mutationFn: (datos) => authService.forgotPassword(datos).then((res) => res.data),
  });
}

/**
 * Definición de la nueva contraseña desde el enlace de un solo uso:
 * `POST /auth/reset-password` (§3.2).
 *
 * Sin invalidación por el mismo motivo: el flujo ocurre sin sesión y se cierra con la
 * navegación a `/login`. El token no se guarda en ningún estado persistente.
 *
 * No confundir con `useResetAdminPassword` (`useUserQueries`): ese es una acción plana
 * y no una mutación porque devuelve la contraseña temporal del usuario, que no debe
 * entrar en la caché de mutaciones.
 */
export function useResetPassword() {
  return useMutation({
    mutationFn: (datos) => authService.resetPassword(datos).then((res) => res.data),
  });
}
