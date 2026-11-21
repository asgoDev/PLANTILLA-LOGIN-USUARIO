import AppError from '../errors/AppError.js';
import { toSessionUserDTO } from '../dtos/user.dto.js';
import {
    buscarUsuario,
    cabecerasDePeticion,
    getAuth,
} from '../../modules/auth/better-auth.js';

/**
 * Rutas permitidas mientras `debeCambiarPassword` es `true`.
 * Normaliza el prefijo `/api/v1` para que el alias versionado aplique la misma regla.
 *
 * @param {import('express').Request} req
 */
const isAllowedDuringPasswordChange = (req) => {
    const pathname = req.originalUrl.split('?')[0].replace(/\/+$/, '') || '/';
    const normalizedPath = pathname.replace(/^\/api\/v1(?=\/)/, '/api');

    return (
        (req.method === 'GET' && normalizedPath === '/api/auth/me') ||
        (req.method === 'POST' && normalizedPath === '/api/auth/logout') ||
        (req.method === 'PUT' && normalizedPath === '/api/profile/password')
    );
};

/**
 * Middleware de autenticación (S4: compuerta sin caché).
 *
 * 1. Obtiene la sesión de Better Auth a partir de la cookie (sin JWT).
 * 2. Lee el usuario por `_id` en **cada** request, con proyección de `estado`,
 *    `role`, `debeCambiarPassword` y los campos del DTO: así la revocación por
 *    cambio de contraseña, baja o rol es inmediata.
 * 3. Rechaza cuentas inactivas.
 * 4. Aplica la compuerta de cambio obligatorio de contraseña.
 *
 * `req.user` mantiene el contrato `{ id, role, debeCambiarPassword }` que consumen
 * `authorize` y los controladores; `req.sessionUser` lleva el `SessionUserDTO`
 * fresco para `GET /auth/me` (evita una segunda lectura por request).
 */
export const authenticate = async (req, res, next) => {
    try {
        const auth = getAuth();
        const sesion = await auth.api.getSession({ headers: cabecerasDePeticion(req) });

        if (!sesion?.user?.id) {
            return next(new AppError(
                'Acceso denegado. No se proporcionó sesión.',
                401,
                'AUTH_TOKEN_MISSING'
            ));
        }

        const usuario = await buscarUsuario(auth, 'id', sesion.user.id);

        if (!usuario) {
            return next(new AppError('Sesión inválida o expirada.', 401, 'AUTH_TOKEN_INVALID'));
        }

        if (usuario.estado === 'inactivo') {
            return next(new AppError(
                'Su cuenta está desactivada. Contacte al administrador.',
                403,
                'ACCOUNT_DISABLED'
            ));
        }

        req.user = {
            id: String(usuario.id),
            role: usuario.role,
            debeCambiarPassword: usuario.debeCambiarPassword === true,
        };
        req.sessionUser = toSessionUserDTO(usuario);

        if (req.user.debeCambiarPassword && !isAllowedDuringPasswordChange(req)) {
            return next(new AppError(
                'Debe cambiar su contraseña antes de continuar.',
                403,
                'PASSWORD_CHANGE_REQUIRED'
            ));
        }

        return next();
    } catch (error) {
        return next(error);
    }
};

/**
 * Middleware de autorización por roles.
 * Recibe un array de roles permitidos y verifica que el rol del usuario esté en la lista.
 *
 * @example
 *  router.get('/admin', authenticate, authorize('admin'), controller);
 */
export const authorize = (...allowedRoles) => {
    return (req, res, next) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return next(new AppError(
                'No tiene permisos para realizar esta acción.',
                403,
                'FORBIDDEN'
            ));
        }
        next();
    };
};
