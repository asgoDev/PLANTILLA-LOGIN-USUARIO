/**
 * session.test.js — `GET /api/auth/me`, `POST /api/auth/logout` y compuerta de
 * cambio obligatorio de contraseña (S1, S2, S4).
 *
 * Presupuesto de rate limiting: este archivo hace 3 inicios de sesión
 * (`authLimiter` permite 10 por IP cada 15 minutos).
 */

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import app from '../../src/server.js';
import {
    PASSWORD_VALIDA,
    atributosDeCookie,
    cabeceraCookie,
    cookieDeSesion,
    crearUsuario,
    setCookiesDe,
} from '../helpers/auth.js';

const CORREO = 'ana@example.test';
const CEDULA = 'V-1234567';

/** Inicia sesión y devuelve la cabecera `Cookie` lista para reenviar. */
const sesionDe = async ({ debeCambiarPassword = false } = {}) => {
    await crearUsuario({ email: CORREO, cedula: CEDULA, debeCambiarPassword });
    const login = await request(app)
        .post('/api/auth/login')
        .send({ identifier: CORREO, password: PASSWORD_VALIDA });

    assert.equal(login.status, 200);
    return cabeceraCookie(setCookiesDe(login));
};

before(conectarBD);
beforeEach(limpiarBD);
after(cerrarBD);

describe('GET /api/auth/me', () => {
    it('responde 401 sin cookie de sesión', async () => {
        const respuesta = await request(app).get('/api/auth/me');

        assert.equal(respuesta.status, 401);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.code, 'AUTH_TOKEN_MISSING');
    });

    it('devuelve el SessionUserDTO con cookie válida', async () => {
        const cookie = await sesionDe();

        const respuesta = await request(app).get('/api/auth/me').set('Cookie', cookie);

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.success, true);
        assert.deepEqual(
            Object.keys(respuesta.body.data).sort(),
            ['apellido', 'debeCambiarPassword', 'email', 'fotoPerfil', 'id', 'nombre', 'role'].sort()
        );
        assert.equal(respuesta.body.data.email, CORREO);
        assert.equal(respuesta.body.data.nombre, 'Ana');
        assert.equal(respuesta.body.data.debeCambiarPassword, false);
        assert.equal(respuesta.body.data._id, undefined);
    });
});

describe('POST /api/auth/logout', () => {
    it('revoca la sesión y limpia la cookie', async () => {
        const cookie = await sesionDe();

        const salida = await request(app).post('/api/auth/logout').set('Cookie', cookie);

        assert.equal(salida.status, 200);
        assert.equal(salida.body.success, true);

        const cookieLimpia = cookieDeSesion(setCookiesDe(salida));
        assert.ok(cookieLimpia, 'el logout debe devolver la cookie de sesión expirada');
        assert.equal(atributosDeCookie(cookieLimpia).get('max-age'), '0');

        // La cookie anterior ya no abre sesión: la fila `session` fue revocada
        const despues = await request(app).get('/api/auth/me').set('Cookie', cookie);
        assert.equal(despues.status, 401);
        assert.equal(despues.body.code, 'AUTH_TOKEN_MISSING');
    });
});

describe('compuerta de cambio obligatorio de contraseña', () => {
    // T2 cerró el puente: el repositorio acepta el id String de Better Auth y el cambio
    // de contraseña se delega en `auth.api.changePassword`, así que la compuerta deja
    // pasar esta única ruta y el cambio termina en 200.
    it('bloquea todo salvo me, logout y PUT /profile/password (que sí completa el cambio)', async () => {
        const cookie = await sesionDe({ debeCambiarPassword: true });

        const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
        assert.equal(me.status, 200);
        assert.equal(me.body.data.debeCambiarPassword, true);

        const perfil = await request(app).get('/api/profile').set('Cookie', cookie);
        assert.equal(perfil.status, 403);
        assert.equal(perfil.body.code, 'PASSWORD_CHANGE_REQUIRED');

        // El alias versionado aplica la misma compuerta (normalización de /api/v1)
        const perfilV1 = await request(app).get('/api/v1/profile').set('Cookie', cookie);
        assert.equal(perfilV1.status, 403);
        assert.equal(perfilV1.body.code, 'PASSWORD_CHANGE_REQUIRED');

        const cambio = await request(app)
            .put('/api/profile/password')
            .set('Cookie', cookie)
            .send({
                currentPassword: PASSWORD_VALIDA,
                newPassword: 'OtraClave123',
                confirmPassword: 'OtraClave123',
            });
        // La compuerta NO bloquea este cambio (por eso no es 403 PASSWORD_CHANGE_REQUIRED)
        assert.equal(cambio.status, 200);
        assert.equal(cambio.body.success, true);

        // El cambio de contraseña revoca las sesiones anteriores y emite una nueva
        // cookie: la anterior ya no abre sesión y la nueva sí.
        const cookieRenovada = cabeceraCookie(setCookiesDe(cambio));
        assert.notEqual(cookieRenovada, '');

        const anterior = await request(app).get('/api/auth/me').set('Cookie', cookie);
        assert.equal(anterior.status, 401);

        const renovada = await request(app).get('/api/auth/me').set('Cookie', cookieRenovada);
        assert.equal(renovada.status, 200);
        assert.equal(renovada.body.data.debeCambiarPassword, false);

        const salida = await request(app).post('/api/auth/logout').set('Cookie', cookieRenovada);
        assert.equal(salida.status, 200);
    });
});
