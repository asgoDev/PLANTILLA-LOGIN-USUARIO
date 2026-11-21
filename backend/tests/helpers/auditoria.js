/**
 * auditoria.js — utilidades para leer la auditoría a través del contrato público.
 *
 * Las pruebas de T3 nunca leen la colección directamente para comprobar el
 * contenido: consultan `GET /api/auditoria` con la cookie del administrador, que es
 * el mismo camino que usa el dashboard (incluye `populate`, DTO y filtros).
 *
 * El middleware de auditoría escribe en el evento `finish` y es fire-and-forget
 * (§6 S3), así que la fila puede aparecer unas milésimas después de la respuesta:
 * por eso se consulta con reintentos acotados en lugar de asumir orden.
 */

import request from 'supertest';

import app from '../../src/server.js';

// Presupuesto de `apiLimiter` (200 peticiones por IP y proceso): la espera es corta y
// acotada. El registro ocurre en el evento `finish`, unas milésimas después.
const ESPERA_MS = 80;
const INTENTOS = 15;

const pausa = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Consulta `GET /api/auditoria` una vez y devuelve el cuerpo paginado.
 *
 * @param {string} cookie   cookie de sesión del administrador
 * @param {object} consulta query params (`accion`, `usuario_id`, `modulo`…)
 * @returns {Promise<{ data: object[], pagination: object }>}
 */
export const consultarAuditoria = async (cookie, consulta = {}) => {
    const respuesta = await request(app)
        .get('/api/auditoria')
        .query(consulta)
        .set('Cookie', cookie);

    if (respuesta.status !== 200) {
        throw new Error(
            `La consulta de auditoría falló: ${respuesta.status} ${respuesta.body?.code ?? ''}`
        );
    }

    return respuesta.body;
};

/**
 * Espera a que exista al menos una fila que cumpla la consulta.
 *
 * @param {string} cookie
 * @param {object} consulta
 * @returns {Promise<{ data: object[], pagination: object }>}
 */
export const esperarLog = async (cookie, consulta = {}) => {
    for (let intento = 0; intento < INTENTOS; intento += 1) {
        const pagina = await consultarAuditoria(cookie, consulta);
        if (pagina.data.length > 0) return pagina;
        await pausa(ESPERA_MS);
    }

    return null;
};

/** ¿Tiene el valor la forma del id que emite Better Auth? (32 alfanuméricos) */
export const esIdString32 = (valor) =>
    typeof valor === 'string' && /^[A-Za-z0-9]{32}$/.test(valor);
