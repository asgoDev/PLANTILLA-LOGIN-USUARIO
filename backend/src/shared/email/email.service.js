/**
 * email.service.js — costura de correo (S5, decisiones #32, #34, #52).
 *
 * `AUTH_EMAIL_ENABLED` lo resuelve `container.js` y llega aquí ya como booleano.
 * El servicio es la ÚNICA fuente de verdad de las capacidades que publica
 * `GET /api/auth/capabilities` y de las guardas `409 EMAIL_NOT_CONFIGURED`, de modo
 * que el flag del servidor no puede desincronizarse (R-32).
 *
 * Nunca se registra el contenido de un mensaje: puede contener datos personales o
 * un enlace de un solo uso (R-31).
 */

import AppError from '../errors/AppError.js';

/** Error único de la costura apagada: 409 con el código del contrato (§3.1). */
export const emailNoConfigurado = () =>
    new AppError(
        'El envío de correo electrónico no está configurado en este servidor.',
        409,
        'EMAIL_NOT_CONFIGURED'
    );

/**
 * ÚNICA fuente de verdad de la recuperación autoservicio (R-32).
 *
 * Decide dos cosas que deben coincidir siempre:
 *  - qué publica `GET /api/auth/capabilities` como `recoveryEnabled`;
 *  - si `forgot-password` / `reset-password` se montan.
 *
 * Es `false` mientras no haya un transporte real de correo (`NullEmailTransport`
 * responde `{ enviado:false }`) o mientras el controlador no implemente los dos
 * manejadores: la API nunca anuncia una capacidad que no puede servir.
 *
 * @param {{ recuperacionHabilitada?: boolean }|null} emailService
 * @param {{ forgotPassword?: Function, resetPassword?: Function }|null} controlador
 * @returns {boolean}
 */
export const recuperacionAutoservicioDisponible = (emailService, controlador) =>
    emailService?.recuperacionHabilitada === true &&
    typeof controlador?.forgotPassword === 'function' &&
    typeof controlador?.resetPassword === 'function';

class EmailService {
    /**
     * @param {object} dependencias
     * @param {{ enviar: (mensaje: object) => Promise<object>, nombre?: string }} dependencias.transport
     * @param {boolean} [dependencias.emailEnabled] valor resuelto de `AUTH_EMAIL_ENABLED`
     */
    constructor({ transport, emailEnabled = false }) {
        this.transport = transport;
        this.emailEnabled = emailEnabled === true;
    }

    /** ¿Hay transporte de correo habilitado en este servidor? */
    get enabled() {
        return this.emailEnabled;
    }

    /** ¿El transporte configurado puede entregar de verdad? `null` = no entrega. */
    get transporteReal() {
        return Boolean(this.transport) && this.transport.nombre !== 'null';
    }

    /**
     * ¿Puede este servidor servir la recuperación autoservicio?
     * El montaje de las rutas y la capacidad publicada derivan de este valor
     * mediante `recuperacionAutoservicioDisponible`.
     */
    get recuperacionHabilitada() {
        return this.emailEnabled === true && this.transporteReal === true;
    }

    /**
     * Capacidades públicas para `GET /api/auth/capabilities`.
     *
     * Ambas derivan del mismo flag del servidor: la recuperación autoservicio solo
     * existe si hay transporte real y rutas servibles (decisión #34), y nunca se
     * leen de una variable de build (R-32).
     *
     * @returns {{ emailEnabled: boolean, recoveryEnabled: boolean }}
     */
    capacidades() {
        return { emailEnabled: this.emailEnabled, recoveryEnabled: this.recuperacionHabilitada };
    }

    /**
     * Envía la invitación de un alta en modo `invitacion`.
     *
     * @param {{ to: string, nombre: string, actorId?: string|null }} datos
     * @returns {Promise<{ enviado: boolean }>}
     */
    async sendInvitation({ to, nombre, actorId = null }) {
        if (!this.emailEnabled) throw emailNoConfigurado();

        return this.transport.enviar({
            to,
            asunto: 'Invitación a la plantilla',
            plantilla: 'invitacion',
            datos: { nombre, actorId },
        });
    }

    /**
     * Envía el enlace de un solo uso del reset administrativo (modo `enlace`).
     *
     * @param {{ to: string, nombre: string, actorId?: string|null }} datos
     * @returns {Promise<{ enviado: boolean }>}
     */
    async sendPasswordReset({ to, nombre, actorId = null }) {
        if (!this.emailEnabled) throw emailNoConfigurado();

        return this.transport.enviar({
            to,
            asunto: 'Restablecimiento de contraseña',
            plantilla: 'reset-password',
            datos: { nombre, actorId },
        });
    }
}

export default EmailService;
