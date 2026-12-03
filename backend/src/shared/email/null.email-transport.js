/**
 * NullEmailTransport — costura de correo sin proveedor (decisión #32, #52).
 *
 * No hay servicio externo ni dependencia nueva en esta migración. El transporte
 * nulo acepta el mensaje y no hace nada: ni lo registra ni lo persiste, porque el
 * cuerpo puede contener datos personales o una credencial temporal.
 *
 * Sustituirlo por un transporte real es lo único necesario para activar el modo
 * con correo; `EmailService` y sus llamadores no cambian.
 */
class NullEmailTransport {
    constructor() {
        /** Identificador estable del transporte activo. */
        this.nombre = 'null';
    }

    /**
     * "Envía" un mensaje: no hay transporte configurado.
     *
     * @param {{ to: string, asunto: string, plantilla: string, datos?: object }} _mensaje
     * @returns {Promise<{ enviado: false, motivo: string }>}
     */
    async enviar(_mensaje) {
        return { enviado: false, motivo: 'sin-transporte-configurado' };
    }
}

export default NullEmailTransport;
