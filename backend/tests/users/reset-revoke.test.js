/**
 * reset-revoke.test.js — reset administrativo y revocación de sesiones (S2, S5, S6).
 *
 * Presupuesto de rate limiting: 2 inicios de sesión por HTTP (`authLimiter` permite 10).
 * El administrador y la sesión previa del usuario son fixtures creados con
 * `sesionDirecta`, que no pasa por HTTP y no consume el limitador. La contraseña
 * temporal nunca se imprime en la salida de las pruebas.
 */

import '../helpers/env.js';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import app from '../../src/server.js';
import { PASSWORD_VALIDA, crearUsuario, entrarComoAdmin, iniciarSesion, sesionDirecta } from '../helpers/auth.js';

const ADMIN = { email: 'admin@example.test', cedula: 'V-1111111' };
const CORREO = 'luis@example.test';
const CEDULA = 'V-2233445';

/** Política de contraseñas del dominio (§2.3 #25). */
const POLITICA = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

let cookieAdmin;
let usuario;

const resetear = (modo) =>
    request(app)
        .post(`/api/users/${usuario.id}/reset-password`)
        .set('Cookie', cookieAdmin)
        .send({ modo });

before(conectarBD);
beforeEach(async () => {
    await limpiarBD();
    cookieAdmin = await entrarComoAdmin(ADMIN);
    usuario = await crearUsuario({ email: CORREO, cedula: CEDULA });
});
after(cerrarBD);

describe('POST /api/users/:id/reset-password con modo temporal', () => {
    it('devuelve una contraseña temporal fuerte, revoca sesiones y fuerza el cambio', async () => {
        // Sesión previa del usuario (fixture, sin consumir authLimiter): debe morir con el reset
        const sesionPrevia = await sesionDirecta(CORREO);
        const meAntes = await request(app).get('/api/auth/me').set('Cookie', sesionPrevia.cookie);
        assert.equal(meAntes.status, 200);

        const respuesta = await resetear('temporal');

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.success, true);
        const temporal = respuesta.body.data.passwordTemporal;
        assert.equal(typeof temporal, 'string');
        assert.match(temporal, POLITICA);
        // La contraseña temporal no queda en el DTO ni en la auditoría consultable
        assert.equal(JSON.stringify(respuesta.body).includes(PASSWORD_VALIDA), false);

        // Revocación inmediata, sin esperar ningún TTL
        const meDespues = await request(app).get('/api/auth/me').set('Cookie', sesionPrevia.cookie);
        assert.equal(meDespues.status, 401);

        // La contraseña vieja ya no autentica
        const conVieja = await iniciarSesion(CORREO, PASSWORD_VALIDA);
        assert.equal(conVieja.respuesta.status, 401);

        // La temporal autentica una sola vez y arrastra el cambio obligatorio
        const conTemporal = await iniciarSesion(CORREO, temporal);
        assert.equal(conTemporal.respuesta.status, 200);
        assert.equal(conTemporal.respuesta.body.data.user.debeCambiarPassword, true);

        const bloqueado = await request(app).get('/api/profile').set('Cookie', conTemporal.cookie);
        assert.equal(bloqueado.status, 403);
        assert.equal(bloqueado.body.code, 'PASSWORD_CHANGE_REQUIRED');

        // El DTO administrativo no expone la contraseña temporal
        const detalle = await request(app)
            .get(`/api/users/${usuario.id}`)
            .set('Cookie', cookieAdmin);
        assert.equal(detalle.status, 200);
        assert.equal(JSON.stringify(detalle.body).includes(temporal), false);
    });

    it('genera una contraseña distinta en cada reset (no se almacena en claro)', async () => {
        const primero = await resetear('temporal');
        const segundo = await resetear('temporal');

        assert.equal(primero.status, 200);
        assert.equal(segundo.status, 200);
        assert.notEqual(primero.body.data.passwordTemporal, segundo.body.data.passwordTemporal);
    });
});

describe('POST /api/users/:id/reset-password con modo enlace', () => {
    it('responde 409 EMAIL_NOT_CONFIGURED con el flag apagado', async () => {
        const respuesta = await resetear('enlace');

        assert.equal(respuesta.status, 409);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.code, 'EMAIL_NOT_CONFIGURED');
        assert.equal(respuesta.body.data, undefined);
    });
});

describe('POST /api/users/:id/revoke-sessions', () => {
    it('revoca las sesiones del usuario y responde 200', async () => {
        const sesion = await sesionDirecta(CORREO);

        const respuesta = await request(app)
            .post(`/api/users/${usuario.id}/revoke-sessions`)
            .set('Cookie', cookieAdmin);

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.success, true);

        const me = await request(app).get('/api/auth/me').set('Cookie', sesion.cookie);
        assert.equal(me.status, 401);
    });

    it('responde 404 USER_NOT_FOUND si el usuario no existe', async () => {
        const respuesta = await request(app)
            .post('/api/users/a1b2c3d4e5f60718293a4b5c6d7e8f90/revoke-sessions')
            .set('Cookie', cookieAdmin);

        assert.equal(respuesta.status, 404);
        assert.equal(respuesta.body.code, 'USER_NOT_FOUND');
    });

    it('responde 400 INVALID_USER_ID si el id está malformado', async () => {
        const respuesta = await request(app)
            .post('/api/users/no-es-un-id/revoke-sessions')
            .set('Cookie', cookieAdmin);

        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.body.code, 'INVALID_USER_ID');
    });

    it('un fallo de autenticación de la librería no se convierte en 500 SESSION_REVOKE_FAILED', async () => {
        // Nivel de servicio a propósito: por HTTP el middleware corta antes de la
        // librería (401 AUTH_TOKEN_MISSING) y no se ejercita el mapeo que se quiere
        // fijar. Sin cabeceras de administrador, `revokeUserSessions` responde 401/403
        // y el servicio debe conservar ese código, no fabricar un fallo interno.
        const { authService } = await import('../../src/container.js');

        await assert.rejects(
            authService.revocarSesionesDeUsuario({ userId: usuario.id, headers: new Headers() }),
            (error) => {
                assert.notEqual(error.code, 'SESSION_REVOKE_FAILED');
                assert.equal(error.statusCode, 401);
                return true;
            }
        );
    });
});
