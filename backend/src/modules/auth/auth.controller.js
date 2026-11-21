import AppError from '../../shared/errors/AppError.js';
import { successResponse } from '../../shared/dtos/response.dto.js';
import { toSessionUserDTO } from '../../shared/dtos/user.dto.js';
import { recuperacionAutoservicioDisponible } from '../../shared/email/email.service.js';
import { cabecerasDePeticion } from './better-auth.js';

/**
 * Guarda de CSRF del wrapper (H-02 / R-33).
 *
 * `auth.api` **no** valida `Origin`: ese middleware vive en el handler nativo de
 * Better Auth, que no se monta (decisión #11). Por tanto cada wrapper mutante
 * valida el origen aquí, antes de llamar a la librería, de modo que una petición
 * rechazada no llega a emitir `Set-Cookie`.
 *
 * Un POST sin `Origin` se acepta: lo cubre `SameSite=Lax`.
 *
 * @param {object} auth instancia de Better Auth
 * @param {import('express').Request} req
 */
const validarOrigen = async (auth, req) => {
    const origen = req.headers.origin;
    if (!origen) return;

    const contexto = await auth.$context;
    if (!contexto.isTrustedOrigin(origen)) {
        throw new AppError('Origen no permitido.', 403, 'INVALID_ORIGIN');
    }
};

/** Reenvía cada `Set-Cookie` de Better Auth a la respuesta de Express. */
const copiarSetCookie = (res, setCookies) => {
    for (const linea of setCookies) res.append('set-cookie', linea);
};

/**
 * Controlador de autenticación por cookie.
 *
 * Construye siempre el envelope del contrato: el cuerpo de Better Auth no se
 * reenvía nunca, así que `token`/`accessToken` no llegan al cliente (H-05).
 */
class AuthController {
    constructor({ authService, emailService }) {
        this.authService = authService;
        this.emailService = emailService ?? null;
    }

    /**
     * POST /api/auth/login
     */
    async login(req, res, next) {
        try {
            await validarOrigen(this.authService.obtenerAuth(), req);

            const { setCookies, usuario, sessionExpiry } = await this.authService.login({
                identifier: req.body?.identifier,
                password: req.body?.password,
                headers: cabecerasDePeticion(req),
            });

            req.auditUserId = usuario?.id;
            copiarSetCookie(res, setCookies);

            res.json(successResponse(
                { user: toSessionUserDTO(usuario ?? {}), sessionExpiry },
                'Inicio de sesión exitoso'
            ));
        } catch (error) {
            if (error.userId) req.auditUserId = error.userId;
            next(error);
        }
    }

    /**
     * POST /api/auth/logout
     */
    async logout(req, res, next) {
        try {
            await validarOrigen(this.authService.obtenerAuth(), req);

            const { setCookies } = await this.authService.logout({
                headers: cabecerasDePeticion(req),
            });

            copiarSetCookie(res, setCookies);

            res.json(successResponse(null, 'Sesión cerrada exitosamente'));
        } catch (error) {
            next(error);
        }
    }

    /**
     * GET /api/auth/me
     *
     * El DTO se arma en el middleware con la lectura fresca del usuario que hace
     * la compuerta: no se consulta dos veces por request (S4).
     */
    async getMe(req, res, next) {
        try {
            res.json(successResponse(req.sessionUser));
        } catch (error) {
            next(error);
        }
    }

    /**
     * GET /api/auth/capabilities
     *
     * Público y sin PII: solo publica lo que el servidor puede hacer de verdad
     * (§3.2). `recoveryEnabled` sale de `recuperacionAutoservicioDisponible`, la
     * MISMA función que decide si `forgot-password`/`reset-password` se montan, así
     * que la capacidad y el montaje no pueden desincronizarse (R-32).
     */
    async getCapabilities(_req, res, next) {
        try {
            const capacidades = this.emailService.capacidades();

            res.json(successResponse({
                emailEnabled: capacidades.emailEnabled,
                recoveryEnabled: recuperacionAutoservicioDisponible(this.emailService, this),
            }));
        } catch (error) {
            next(error);
        }
    }
}

export default AuthController;
