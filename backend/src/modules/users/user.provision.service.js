/**
 * user.provision.service.js — único punto de creación de usuarios (S5, H-06, H-07).
 *
 * `provisionUser({ datos, modoAlta, actorId })` es la única forma de crear un
 * usuario: la usa el alta administrativa (`POST /api/users`) y el seed (T3).
 *
 * Modos (decisión #29, #33, #50):
 *  - `password`:   contraseña, `emailVerified: true`, `debeCambiarPassword: true`.
 *  - `invitacion`: sin contraseña, `emailVerified: false`, `debeCambiarPassword: false`
 *                  y la invitación se delega en `emailService`; con el flag apagado
 *                  responde 409 EMAIL_NOT_CONFIGURED **antes** de crear nada.
 *
 * El alta con invitación es atómica para el llamador: si el transporte falla o no
 * confirma el envío (`{ enviado: false }`), el usuario recién creado se elimina y la
 * respuesta es 500 `INVITATION_SEND_FAILED`. Nunca queda una cuenta huérfana.
 *
 * Se construye sobre `auth.api.createUser` (plugin admin), que funciona sin sesión
 * —la protección efectiva es la ruta (H-06)— y nunca sobre `signUpEmail`, que está
 * deshabilitado (S12).
 *
 * Este servicio NO guarda ni registra contraseñas: la credencial la hashea Better
 * Auth en la colección `account`.
 */

import AppError from '../../shared/errors/AppError.js';
import { emailNoConfigurado } from '../../shared/email/email.service.js';
import { validatePasswordPolicy } from '../../shared/security/password.policy.js';
import { getAuth } from '../auth/better-auth.js';

/** Modos de alta admitidos (S2, §3.2). */
export const MODOS_ALTA = ['password', 'invitacion'];

/** Modo por defecto del alta: contraseña (§3.2). */
export const MODO_ALTA_POR_DEFECTO = 'password';

/** Campos de dominio opcionales que viajan en `data` y no en el cuerpo del alta. */
const CAMPOS_DOMINIO_OPCIONALES = ['telefono', 'direccion', 'fotoPerfil'];

/**
 * Códigos de un fallo al servir la invitación (no hay código de contrato propio, R-29).
 * El 500 es deliberado: no es culpa del cliente ni un 409 de configuración.
 */
const INVITATION_SEND_FAILED = 'INVITATION_SEND_FAILED';

/**
 * `name` de Better Auth = «nombre apellido» (decisión #8).
 *
 * Vive aquí, en el único punto de creación, y se reutiliza al actualizar para que el
 * campo que consume Better Auth no quede desincronizado.
 *
 * @param {string} [nombre]
 * @param {string} [apellido]
 * @returns {string}
 */
export const nombreCompleto = (nombre, apellido) =>
    [nombre, apellido].filter(Boolean).join(' ').trim();

class ProvisionService {
    /**
     * @param {object} dependencias
     * @param {() => object} [dependencias.getAuth] instancia de Better Auth
     * @param {{ findOne: (query: object) => Promise<object|null> }} dependencias.userRepository
     * @param {import('../../shared/email/email.service.js').default} dependencias.emailService
     */
    constructor({ getAuth: obtenerAuth, userRepository, emailService }) {
        this.obtenerAuth = obtenerAuth ?? getAuth;
        this.userRepo = userRepository;
        this.emailService = emailService;
    }

    /**
     * Crea un usuario en el modo indicado.
     *
     * @param {object} opciones
     * @param {object} opciones.datos      datos ya validados por Zod
     * @param {'password'|'invitacion'} [opciones.modoAlta]
     * @param {string|null} [opciones.actorId] administrador que ejecuta el alta
     * @returns {Promise<object>} usuario creado (id String de 32 caracteres)
     */
    async provisionUser({ datos, modoAlta = MODO_ALTA_POR_DEFECTO, actorId = null }) {
        const modo = modoAlta ?? MODO_ALTA_POR_DEFECTO;
        if (!MODOS_ALTA.includes(modo)) {
            throw new AppError(
                "El modo de alta debe ser 'password' o 'invitacion'.",
                400,
                'INVALID_PROVISION_MODE'
            );
        }

        if (modo === 'invitacion' && datos.password) {
            throw new AppError(
                'El modo invitación no acepta contraseña.',
                400,
                'PASSWORD_NOT_ALLOWED'
            );
        }

        // La cédula no la valida Better Auth: se comprueba aquí para responder 409
        // antes de crear nada (el índice único sigue siendo la última defensa).
        if (datos.cedula) {
            const existente = await this.userRepo.findOne({ cedula: datos.cedula });
            if (existente) {
                throw new AppError(
                    'La cédula ya está registrada por otro usuario.',
                    409,
                    'CEDULA_ALREADY_EXISTS'
                );
            }
        }

        // Con la costura apagada no se crea NINGÚN documento (§6 S2).
        if (modo === 'invitacion' && !this.emailService.enabled) {
            throw emailNoConfigurado();
        }

        const usuario = await this.crearEnBetterAuth({ datos, modo });

        if (modo === 'invitacion') {
            // Alta atómica desde el punto de vista del llamador: si la invitación no se
            // puede servir, el usuario recién creado se elimina y nunca queda una cuenta
            // huérfana que nadie puede usar (R-29).
            try {
                const resultado = await this.emailService.sendInvitation({
                    to: datos.email,
                    nombre: nombreCompleto(datos.nombre, datos.apellido),
                    actorId,
                });

                // `NullEmailTransport` responde `{ enviado: false }` sin lanzar: también
                // es un fallo de alta, no un éxito silencioso.
                if (resultado?.enviado !== true) {
                    throw new Error('el transporte no confirmó el envío de la invitación');
                }
            } catch (error) {
                await this.compensarAltaFallida(usuario.id);

                // La costura apagada conserva su 409 EMAIL_NOT_CONFIGURED.
                if (error instanceof AppError) throw error;

                throw new AppError(
                    'No se pudo enviar la invitación. El alta fue revertida.',
                    500,
                    INVITATION_SEND_FAILED
                );
            }
        }

        return usuario;
    }

    /**
     * Compensa un alta fallida eliminando el usuario recién creado.
     *
     * Usa el borrado de Better Auth (`internalAdapter.deleteUser`), no un `delete` de
     * Mongoose: así se eliminan también la credencial (`account`) y las sesiones. No se
     * usa `auth.api.removeUser` porque es una llamada de administración que exige la
     * sesión del admin en `headers` (H-06) y `provisionUser` no la posee.
     *
     * Un fallo de compensación no sustituye al error original: se informa y se sigue.
     *
     * @param {string} userId
     */
    async compensarAltaFallida(userId) {
        try {
            const contexto = await this.obtenerAuth().$context;
            await contexto.internalAdapter.deleteUser(userId);
        } catch {
            console.error('⚠️  No se pudo revertir el alta fallida del usuario.');
        }
    }

    /**
     * Alta efectiva en Better Auth. La contraseña solo viaja en `password`; los
     * campos de dominio viajan en `data` (`additionalFields`).
     *
     * @param {{ datos: object, modo: string }} opciones
     * @returns {Promise<object>}
     */
    async crearEnBetterAuth({ datos, modo }) {
        const conPassword = modo === 'password';

        // H-07: la política se valida aquí, antes de crear la credencial.
        if (conPassword) validatePasswordPolicy(datos.password);

        const dominio = {
            nombre: datos.nombre,
            apellido: datos.apellido,
            cedula: datos.cedula,
            fechaNacimiento: datos.fechaNacimiento,
            // El rol del dominio no es el `role` por defecto del plugin admin ('user')
            role: datos.role ?? 'usuario',
            estado: datos.estado ?? 'activo',
            emailVerified: conPassword,
            debeCambiarPassword: conPassword,
        };
        for (const campo of CAMPOS_DOMINIO_OPCIONALES) {
            if (datos[campo] !== undefined) dominio[campo] = datos[campo];
        }

        const cuerpo = {
            email: datos.email,
            name: nombreCompleto(datos.nombre, datos.apellido),
            data: dominio,
        };
        if (conPassword) cuerpo.password = datos.password;

        // H-06: `createUser` no exige sesión; la ruta ya exigió rol admin.
        const { user } = await this.obtenerAuth().api.createUser({ body: cuerpo });
        return user;
    }
}

export default ProvisionService;
