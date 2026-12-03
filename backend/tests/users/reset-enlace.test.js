/**
 * reset-enlace.test.js — el reset por enlace no puede mentir (S5, revisión T2).
 *
 * Hallazgo crítico de la revisión: el modo `enlace` sólo miraba la bandera
 * `AUTH_EMAIL_ENABLED` y descartaba el resultado del envío. Con el transporte nulo,
 * respondía 200 «enlace enviado» sin enviar nada. Ahora la costura exige un
 * transporte real y un envío efectivo.
 *
 * Sin base de datos ni `.env`: se inyectan dobles en el constructor del servicio.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import UserService from '../../src/modules/users/user.service.js';

const USUARIO = {
    id: 'a'.repeat(32),
    email: 'ana@example.test',
    nombre: 'Ana',
    apellido: 'Perez',
};

const crearServicio = (emailService) =>
    new UserService({
        userRepository: { findById: async () => USUARIO },
        authService: null,
        provisionService: null,
        emailService,
    });

/** Ejecuta el reset por enlace y devuelve el error, o null si resolvió. */
const intentarEnlace = async (emailService) => {
    try {
        await crearServicio(emailService).resetPassword(USUARIO.id, { modo: 'enlace' });
        return null;
    } catch (error) {
        return error;
    }
};

describe('reset por enlace: exige transporte real', () => {
    it('responde 409 y no intenta enviar cuando sólo hay bandera', async () => {
        let envios = 0;
        const error = await intentarEnlace({
            recuperacionHabilitada: false,
            sendPasswordReset: async () => {
                envios += 1;
                return { enviado: false };
            },
        });

        assert.ok(error, 'debe fallar');
        assert.equal(error.statusCode, 409);
        assert.equal(error.code, 'EMAIL_NOT_CONFIGURED');
        assert.equal(envios, 0, 'no debe llamar al transporte si no está habilitado');
    });

    it('responde 502 cuando el transporte no confirma el envío', async () => {
        const error = await intentarEnlace({
            recuperacionHabilitada: true,
            sendPasswordReset: async () => ({ enviado: false, motivo: 'sin-transporte-configurado' }),
        });

        assert.ok(error, 'un envío que no salió no puede ser un éxito');
        assert.equal(error.statusCode, 502);
        assert.equal(error.code, 'EMAIL_SEND_FAILED');
    });

    it('responde bien sólo si el envío se confirma', async () => {
        const error = await intentarEnlace({
            recuperacionHabilitada: true,
            sendPasswordReset: async () => ({ enviado: true }),
        });

        assert.equal(error, null);
    });
});
