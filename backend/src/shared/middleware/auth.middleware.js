import { verifyAccessToken } from '../../infrastructure/jwt/jwt.utils.js';
import AppError from '../errors/AppError.js';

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
 * Middleware de autenticación.
 * Verifica el accessToken de:
 *   1. Header Authorization: Bearer <token>  (prioridad, compatible con iOS/ITP)
 *   2. Cookie httpOnly accessToken            (fallback, escritorio)
 */
export const authenticate = (req, res, next) => {
    // 1. Intentar extraer del header Authorization
    let token = null;
    const authHeader = req.headers.authorization;
    if (authHeader && /^bearer /i.test(authHeader)) {
        token = authHeader.split(' ')[1];
    }

    // 2. Fallback a cookie
    if (!token) {
        token = req.cookies?.accessToken;
    }

    if (!token) {
        return next(new AppError(
            'Acceso denegado. No se proporcionó token.',
            401,
            'AUTH_TOKEN_MISSING'
        ));
    }

    try {
        const decoded = verifyAccessToken(token);
        req.user = decoded; // { id, role, iat, exp }

        if (decoded.pwdChange && !isAllowedDuringPasswordChange(req)) {
            return next(new AppError(
                'Debe cambiar su contraseña antes de continuar.',
                403,
                'PASSWORD_CHANGE_REQUIRED'
            ));
        }

        next();
    } catch (error) {
        if (error instanceof AppError) return next(error);
        return next(new AppError('Token inválido o expirado.', 401, 'AUTH_TOKEN_INVALID'));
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
