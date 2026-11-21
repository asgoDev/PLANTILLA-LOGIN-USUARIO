/**
 * origin.test.js — validación de `Origin` en los wrappers (H-02 / R-33).
 *
 * `auth.api` no valida `Origin` por sí solo (ese middleware vive en el handler
 * nativo, que no se monta), así que la guarda es responsabilidad del wrapper:
 * una mutación con origen no confiable debe responder 403 **sin** `Set-Cookie`.
 *
 * Presupuesto de rate limiting: 4 peticiones a /login de las 10 que permite
 * `authLimiter` por IP cada 15 minutos.
 */

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import app from '../../src/server.js';
import {
    PASSWORD_VALIDA,
    cabeceraCookie,
    crearUsuario,
    setCookiesDe,
} from '../helpers/auth.js';

const CORREO = 'ana@example.test';
const CEDULA = 'V-1234567';

/** Origen confiable según la configuración del entorno (FRONTEND_URL o baseURL). */
const ORIGEN_CONFIABLE = String(
    process.env.FRONTEND_URL || process.env.BETTER_AUTH_URL || 'http://localhost:5000'
).split(',')[0].trim();

const ORIGEN_MALICIOSO = 'https://evil.example.test';

before(conectarBD);
beforeEach(limpiarBD);
after(cerrarBD);

describe('validación de Origin en el wrapper', () => {
    it('acepta el login desde un origen confiable y emite la cookie', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA });

        const respuesta = await request(app)
            .post('/api/auth/login')
            .set('Origin', ORIGEN_CONFIABLE)
            .send({ identifier: CORREO, password: PASSWORD_VALIDA });

        assert.equal(respuesta.status, 200);
        assert.equal(setCookiesDe(respuesta).length > 0, true);
    });

    it('rechaza el login desde un origen no confiable sin emitir Set-Cookie', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA });

        const respuesta = await request(app)
            .post('/api/auth/login')
            .set('Origin', ORIGEN_MALICIOSO)
            .send({ identifier: CORREO, password: PASSWORD_VALIDA });

        assert.equal(respuesta.status, 403);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.code, 'INVALID_ORIGIN');
        assert.deepEqual(setCookiesDe(respuesta), []);
    });

    it('rechaza el logout desde un origen no confiable', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA });
        const login = await request(app)
            .post('/api/auth/login')
            .set('Origin', ORIGEN_CONFIABLE)
            .send({ identifier: CORREO, password: PASSWORD_VALIDA });
        assert.equal(login.status, 200);
        const cookie = cabeceraCookie(setCookiesDe(login));

        const respuesta = await request(app)
            .post('/api/auth/logout')
            .set('Origin', ORIGEN_MALICIOSO)
            .set('Cookie', cookie);

        assert.equal(respuesta.status, 403);
        assert.equal(respuesta.body.code, 'INVALID_ORIGIN');
        assert.deepEqual(setCookiesDe(respuesta), []);

        // La sesión sigue viva: el logout rechazado no revocó nada
        const sesion = await request(app).get('/api/auth/me').set('Cookie', cookie);
        assert.equal(sesion.status, 200);
    });

    it('acepta una mutación sin cabecera Origin (SameSite=Lax es la barrera)', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA });

        const respuesta = await request(app)
            .post('/api/auth/login')
            .send({ identifier: CORREO, password: PASSWORD_VALIDA });

        assert.equal(respuesta.status, 200);
    });
});
