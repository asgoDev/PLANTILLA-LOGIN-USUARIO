/**
 * betterAuthErrorMap.js — tabla de mapeo de errores de Better Auth al envelope del contrato.
 *
 * Motivo: Better Auth lanza `APIError` (o responde con `{ code, message }` cuando se
 * usa `asResponse: true`) con códigos y **mensajes en inglés**. El contrato (§3.1)
 * exige mensajes en español y códigos propios; nunca se reenvía el texto de la librería.
 *
 * Consumidores:
 *  - `shared/middleware/errorHandler.js` para los `APIError` lanzados por `auth.api`.
 *  - `auth.controller.js` para los fallos devueltos como `Response` (`asResponse: true`).
 */

/** Mensaje genérico para cualquier fallo de credenciales (evita enumeración de usuarios). */
const CREDENCIALES_INVALIDAS = 'Credenciales inválidas.';

/**
 * Tabla: código de Better Auth → { status, code, message } del envelope.
 * Los códigos que no figuran aquí caen al mapeo por defecto.
 */
const TABLA = {
    // ── Credenciales ────────────────────────────────────────────────────────
    INVALID_EMAIL_OR_PASSWORD: { status: 401, code: 'INVALID_CREDENTIALS', message: CREDENCIALES_INVALIDAS },
    INVALID_PASSWORD: { status: 401, code: 'INVALID_CREDENTIALS', message: CREDENCIALES_INVALIDAS },
    INVALID_EMAIL: { status: 401, code: 'INVALID_CREDENTIALS', message: CREDENCIALES_INVALIDAS },
    INVALID_USER: { status: 401, code: 'INVALID_CREDENTIALS', message: CREDENCIALES_INVALIDAS },
    USER_NOT_FOUND: { status: 401, code: 'INVALID_CREDENTIALS', message: CREDENCIALES_INVALIDAS },
    CREDENTIAL_ACCOUNT_NOT_FOUND: { status: 401, code: 'INVALID_CREDENTIALS', message: CREDENCIALES_INVALIDAS },

    // ── Sesión ──────────────────────────────────────────────────────────────
    SESSION_EXPIRED: { status: 401, code: 'SESSION_EXPIRED', message: 'La sesión expiró. Inicie sesión nuevamente.' },
    FAILED_TO_GET_SESSION: { status: 401, code: 'AUTH_TOKEN_INVALID', message: 'Sesión inválida o expirada.' },
    SESSION_NOT_FRESH: { status: 403, code: 'SESSION_NOT_FRESH', message: 'Vuelva a iniciar sesión para continuar.' },
    UNAUTHORIZED: { status: 401, code: 'AUTH_TOKEN_MISSING', message: 'Acceso denegado. No se proporcionó sesión.' },

    // ── Cuenta ──────────────────────────────────────────────────────────────
    EMAIL_NOT_VERIFIED: { status: 403, code: 'EMAIL_NOT_VERIFIED', message: 'Debe verificar su correo electrónico.' },
    BANNED_USER: { status: 403, code: 'ACCOUNT_DISABLED', message: 'Su cuenta está desactivada. Contacte al administrador.' },
    USER_ALREADY_EXISTS: { status: 409, code: 'EMAIL_ALREADY_EXISTS', message: 'El correo electrónico ya está registrado.' },
    USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: { status: 409, code: 'EMAIL_ALREADY_EXISTS', message: 'El correo electrónico ya está registrado.' },

    // ── Contraseña y validación ─────────────────────────────────────────────
    PASSWORD_TOO_SHORT: { status: 400, code: 'INVALID_PASSWORD_POLICY', message: 'La contraseña no cumple la política mínima.' },
    PASSWORD_TOO_LONG: { status: 400, code: 'INVALID_PASSWORD_POLICY', message: 'La contraseña no cumple la política mínima.' },
    INVALID_TOKEN: { status: 400, code: 'INVALID_TOKEN', message: 'El token no es válido o expiró.' },
    TOKEN_EXPIRED: { status: 400, code: 'INVALID_TOKEN', message: 'El token no es válido o expiró.' },
    VALIDATION_ERROR: { status: 400, code: 'VALIDATION_ERROR', message: 'Error de validación.' },
    MISSING_FIELD: { status: 400, code: 'VALIDATION_ERROR', message: 'Error de validación.' },

    // ── Origen y CSRF (guarda del wrapper, H-02) ────────────────────────────
    INVALID_ORIGIN: { status: 403, code: 'INVALID_ORIGIN', message: 'Origen no permitido.' },
    MISSING_OR_NULL_ORIGIN: { status: 403, code: 'INVALID_ORIGIN', message: 'Origen no permitido.' },
    CROSS_SITE_NAVIGATION_LOGIN_BLOCKED: { status: 403, code: 'INVALID_ORIGIN', message: 'Origen no permitido.' },

    // ── Registro deshabilitado (no hay alta pública, decisión #28) ──────────
    EMAIL_PASSWORD_SIGN_UP_DISABLED: { status: 404, code: 'ROUTE_NOT_FOUND', message: 'Ruta no encontrada.' },
    EMAIL_PASSWORD_DISABLED: { status: 404, code: 'ROUTE_NOT_FOUND', message: 'Ruta no encontrada.' },

    // ── Fallos internos de la librería ──────────────────────────────────────
    FAILED_TO_CREATE_USER: { status: 500, code: 'AUTH_INTERNAL_ERROR', message: 'Error interno del servidor.' },
    FAILED_TO_CREATE_SESSION: { status: 500, code: 'AUTH_INTERNAL_ERROR', message: 'Error interno del servidor.' },
    FAILED_TO_UPDATE_USER: { status: 500, code: 'AUTH_INTERNAL_ERROR', message: 'Error interno del servidor.' },
};

/** Respuesta por defecto para códigos desconocidos de cliente: nunca se filtra el mensaje original. */
const POR_DEFECTO = { status: 400, code: 'AUTH_ERROR', message: 'No se pudo completar la operación de autenticación.' };

/** Respuesta por defecto para fallos internos (5xx) de la librería. */
const ERROR_INTERNO = { status: 500, code: 'AUTH_INTERNAL_ERROR', message: 'Error interno del servidor.' };

/**
 * Mapea un código de Better Auth al envelope propio.
 *
 * @param {string|null|undefined} codigo Código de `APIError.body.code`
 * @param {number} [statusSugerido]      Código HTTP de la respuesta, si se conoce
 * @returns {{ status: number, code: string, message: string }}
 */
export const mapearErrorBetterAuth = (codigo, statusSugerido) => {
    // Un 5xx de la librería NUNCA se degrada a 4xx (sería culpar al cliente de un fallo
    // interno) y nunca se traduce como un código de cliente, aunque el código sea conocido.
    if (Number.isInteger(statusSugerido) && statusSugerido >= 500) {
        return { ...ERROR_INTERNO };
    }

    const entrada = codigo ? TABLA[codigo] : null;
    if (entrada) return { ...entrada };

    // Código desconocido con 4xx: se conserva el status, el mensaje sigue siendo propio.
    const status = Number.isInteger(statusSugerido) && statusSugerido >= 400 && statusSugerido < 500
        ? statusSugerido
        : POR_DEFECTO.status;

    return { ...POR_DEFECTO, status };
};
