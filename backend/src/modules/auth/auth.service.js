import AppError from '../../shared/errors/AppError.js';
import { mapearErrorBetterAuth } from '../../shared/errors/betterAuthErrorMap.js';
import { validatePasswordPolicy } from '../../shared/security/password.policy.js';
import { buscarUsuario, getAuth, SESSION_EXPIRES_IN } from './better-auth.js';

/** Cédula con prefijo: V-1234567 / E-1234567 (se normaliza a mayúsculas). */
const CEDULA_CON_PREFIJO = /^([VE])-(\d{6,9})$/i;

/** Cédula sin prefijo: solo dígitos. Se asume el prefijo venezolano `V-`. */
const CEDULA_SIN_PREFIJO = /^\d{6,9}$/;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Email sintácticamente válido que no pertenece a ninguna cuenta.
 *
 * Se usa cuando el identificador no resuelve a un usuario para que `signInEmail`
 * haga exactamente el mismo trabajo (verificación de contraseña incluida) que con
 * una cuenta real: así no hay diferencia de tiempo que permita enumerar cuentas
 * (R-22). El valor es determinista para que el trabajo sea idéntico en cada intento.
 */
export const EMAIL_INEXISTENTE = 'identificador-no-registrado@invalid.test';

/**
 * Normaliza el identificador de login a `{ tipo, valor }`.
 *
 * Reglas (S2 + normalización de cédula):
 *  - email           → minúsculas.
 *  - `V-1234567`/`E-1234567` → prefijo en mayúsculas.
 *  - solo dígitos    → se les antepone `V-`.
 *  - cualquier otra cosa → `null` (el fallo no distingue si la cuenta existe).
 *
 * @param {string} identificador
 * @returns {{ tipo: 'email'|'cedula', valor: string }|null}
 */
export const normalizarIdentificador = (identificador) => {
    const valor = String(identificador ?? '').trim();
    if (!valor) return null;

    const conPrefijo = valor.match(CEDULA_CON_PREFIJO);
    if (conPrefijo) return { tipo: 'cedula', valor: `${conPrefijo[1].toUpperCase()}-${conPrefijo[2]}` };

    if (CEDULA_SIN_PREFIJO.test(valor)) return { tipo: 'cedula', valor: `V-${valor}` };

    if (EMAIL_REGEX.test(valor)) return { tipo: 'email', valor: valor.toLowerCase() };

    return null;
};

/** Cuerpo JSON de una respuesta de `auth.api`, tolerante a respuestas vacías. */
const cuerpoJson = async (respuesta) => {
    try {
        return await respuesta.json();
    } catch {
        return null;
    }
};

/** Set-Cookie de una respuesta de `auth.api` (valores nunca se registran). */
const setCookiesDe = (respuesta) => {
    if (typeof respuesta.headers?.getSetCookie === 'function') return respuesta.headers.getSetCookie();
    const simple = respuesta.headers?.get?.('set-cookie');
    return simple ? [simple] : [];
};

/**
 * Revoca la sesión que acaba de crear `signInEmail` cuando la cuenta no puede usarla.
 *
 * Se reenvía la cookie recién emitida a `signOut` para borrar la fila `session`:
 * así el cliente no recibe una cookie utilizable aunque la respuesta sea de error.
 * Un fallo aquí no debe tapar el 403 que se va a devolver.
 */
const revocarSesionRecienCreada = async (auth, setCookies) => {
    const cookie = setCookies.map((linea) => linea.split(';')[0].trim()).join('; ');
    if (!cookie) return;

    try {
        await auth.api.signOut({ headers: new Headers({ cookie }), asResponse: true });
    } catch {
        // La revocación es best-effort: la respuesta al cliente sigue siendo 403 y sin cookie.
    }
};

/**
 * Núcleo de autenticación por cookie.
 *
 * No hay JWT, ni bcrypt, ni blacklist: la sesión vive en la cookie de Better Auth y
 * la compuerta de autorización la revalida contra el usuario en cada request (S4).
 *
 * El servicio devuelve las cabeceras `Set-Cookie` ya extraídas y el usuario de
 * Better Auth; el controlador solo las reenvía y arma el envelope. El cuerpo de la
 * librería **nunca** se reenvía, así que `token` no puede filtrarse (H-05).
 */
class AuthService {
    /**
     * @param {{ getAuth?: () => object }} [dependencias]
     */
    constructor({ getAuth: obtenerAuth } = {}) {
        this.obtenerAuth = obtenerAuth ?? getAuth;
    }

    /**
     * Autentica con email o cédula y devuelve la sesión recién creada.
     *
     * @param {object}   datos
     * @param {string}   datos.identifier  Email o cédula, ya validado por Zod
     * @param {string}   datos.password    Contraseña en texto plano
     * @param {Headers}  datos.headers     Cabeceras de la petición (cookies + IP de sesión)
     * @returns {Promise<{ setCookies: string[], usuario: object, sessionExpiry: number }>}
     */
    async login({ identifier, password, headers }) {
        const normalizado = normalizarIdentificador(identifier);
        const auth = this.obtenerAuth();

        // R-22 cerrado: NUNCA se responde antes de autenticar. Un identificador que no
        // resuelve (email desconocido o cédula inexistente) se autentica contra un email
        // inexistente determinista, para que la librería haga el mismo trabajo de
        // verificación de contraseña y no haya canal de tiempo que enumere cuentas.
        const usuario = normalizado ? await buscarUsuario(auth, normalizado.tipo, normalizado.valor) : null;

        const respuesta = await auth.api.signInEmail({
            body: { email: usuario?.email ?? EMAIL_INEXISTENTE, password },
            headers,
            asResponse: true,
        });

        if (!respuesta.ok) {
            // Credenciales inválidas (cuenta inexistente o contraseña incorrecta): mismo 401
            const cuerpo = await cuerpoJson(respuesta);
            const mapeado = mapearErrorBetterAuth(cuerpo?.code, respuesta.status);
            throw new AppError(mapeado.message, mapeado.status, mapeado.code);
        }

        const cuerpo = await cuerpoJson(respuesta);
        const setCookies = setCookiesDe(respuesta);

        // R-22 cerrado: la cuenta desactivada se revela SOLO con credenciales ya
        // verificadas. La sesión recién creada se revoca y no se emite cookie.
        if (usuario?.estado === 'inactivo') {
            await revocarSesionRecienCreada(auth, setCookies);

            const error = new AppError(
                'Su cuenta está desactivada. Contacte al administrador.',
                403,
                'ACCOUNT_DISABLED'
            );
            error.userId = usuario.id; // contexto para auditoría
            throw error;
        }

        return {
            setCookies,
            usuario: cuerpo?.user ?? null,
            sessionExpiry: Date.now() + SESSION_EXPIRES_IN * 1000,
        };
    }

    /**
     * Cierra la sesión activa: Better Auth revoca la fila `session` y devuelve la
     * cookie de sesión expirada para que el cliente la borre.
     *
     * @param {{ headers: Headers }} datos
     * @returns {Promise<{ setCookies: string[] }>}
     */
    async logout({ headers }) {
        const respuesta = await this.obtenerAuth().api.signOut({ headers, asResponse: true });

        if (!respuesta.ok) {
            const cuerpo = await cuerpoJson(respuesta);
            const mapeado = mapearErrorBetterAuth(cuerpo?.code, respuesta.status);
            throw new AppError(mapeado.message, mapeado.status, mapeado.code);
        }

        return { setCookies: setCookiesDe(respuesta) };
    }

    /**
     * Revoca TODAS las sesiones de un usuario (S4, S5, S6).
     *
     * Es la única implementación de la revocación global de administración: la usan
     * el reset de contraseña, el cambio de `role`/`estado`, la baja lógica y
     * `POST /users/:id/revoke-sessions`.
     *
     * H-06: `revokeUserSessions` es una llamada de administración, así que reenvía
     * las cabeceras (cookies) del admin que la ejecuta.
     *
     * Errores: un 401/403 de la librería es un problema de autenticación del que
     * ejecuta la operación y se mapea a su propio código; `SESSION_REVOKE_FAILED`
     * queda reservado para fallos internos (5xx, excepción de transporte).
     *
     * @param {{ userId: string, headers?: Headers }} datos
     * @returns {Promise<true>}
     */
    async revocarSesionesDeUsuario({ userId, headers }) {
        let respuesta;

        try {
            respuesta = await this.obtenerAuth().api.revokeUserSessions({
                body: { userId },
                headers,
                asResponse: true,
            });
        } catch {
            // Excepción de red o de la librería: fallo interno de verdad
            throw new AppError(
                'No se pudieron revocar las sesiones del usuario.',
                500,
                'SESSION_REVOKE_FAILED'
            );
        }

        if (respuesta.ok) return true;

        // La sesión del admin que ejecuta la operación es el problema: 401/403 propios
        if (respuesta.status === 401 || respuesta.status === 403) {
            const cuerpo = await cuerpoJson(respuesta);
            const mapeado = mapearErrorBetterAuth(cuerpo?.code, respuesta.status);
            throw new AppError(mapeado.message, mapeado.status, mapeado.code);
        }

        throw new AppError(
            'No se pudieron revocar las sesiones del usuario.',
            500,
            'SESSION_REVOKE_FAILED'
        );
    }

    /**
     * Fija la contraseña de un usuario (reset administrativo).
     *
     * H-07 / R-27: la política se valida AQUÍ, antes de llamar a la librería, porque
     * `setUserPassword` acepta `aaaaaaaa`. La contraseña no se registra ni se audita.
     *
     * @param {{ userId: string, newPassword: string, headers?: Headers }} datos
     * @returns {Promise<true>}
     */
    async definirPassword({ userId, newPassword, headers }) {
        validatePasswordPolicy(newPassword);

        const respuesta = await this.obtenerAuth().api.setUserPassword({
            body: { userId, newPassword },
            headers,
            asResponse: true,
        });

        if (!respuesta.ok) {
            if (respuesta.status === 404) {
                throw new AppError('Usuario no encontrado.', 404, 'USER_NOT_FOUND');
            }
            const cuerpo = await cuerpoJson(respuesta);
            const mapeado = mapearErrorBetterAuth(cuerpo?.code, respuesta.status);
            throw new AppError(mapeado.message, mapeado.status, mapeado.code);
        }

        return true;
    }

    /**
     * Cambia la contraseña del usuario autenticado verificando la actual.
     *
     * Con `revokeOtherSessions` la librería borra TODAS las sesiones del usuario
     * (revocación global) y emite una sesión y una cookie nuevas, que se reenvían al
     * cliente. Así el cambio de contraseña cierra las sesiones abiertas en la misma
     * operación (S4, R-02).
     *
     * H-07: la política se valida antes de llamar a la librería.
     *
     * @param {{ currentPassword: string, newPassword: string, headers: Headers }} datos
     * @returns {Promise<{ setCookies: string[] }>}
     */
    async cambiarPasswordPropia({ currentPassword, newPassword, headers }) {
        validatePasswordPolicy(newPassword);

        const respuesta = await this.obtenerAuth().api.changePassword({
            body: { currentPassword, newPassword, revokeOtherSessions: true },
            headers,
            asResponse: true,
        });

        if (!respuesta.ok) {
            const cuerpo = await cuerpoJson(respuesta);

            if (cuerpo?.code === 'INVALID_PASSWORD') {
                throw new AppError(
                    'La contraseña actual es incorrecta.',
                    401,
                    'INVALID_CURRENT_PASSWORD'
                );
            }

            const mapeado = mapearErrorBetterAuth(cuerpo?.code, respuesta.status);
            throw new AppError(mapeado.message, mapeado.status, mapeado.code);
        }

        return { setCookies: setCookiesDe(respuesta) };
    }
}

export default AuthService;
