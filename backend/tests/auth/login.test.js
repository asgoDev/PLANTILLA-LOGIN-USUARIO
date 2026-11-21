/**
 * login.test.js — contrato de `POST /api/auth/login` (S1, S2, S3).
 *
 * Presupuesto de rate limiting: `authLimiter` permite 10 intentos cada 15 minutos
 * por IP en memoria, así que este archivo hace como máximo 10 peticiones a /login.
 */

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import app from '../../src/server.js';
import {
    MAX_AGE_ESPERADO,
    PASSWORD_VALIDA,
    atributosEsperados,
    cookieDeSesion,
    crearUsuario,
    setCookiesDe,
} from '../helpers/auth.js';

const CORREO = 'ana@example.test';
const CEDULA = 'V-1234567';

/** Atributos de cookie exigidos por S1 (Secure depende del `baseURL` configurado). */
const ESPERA_COOKIE_SEGURA = String(process.env.BETTER_AUTH_URL ?? '').startsWith('https:');

const login = (datos, cabeceras = {}) =>
    request(app).post('/api/auth/login').set(cabeceras).send(datos);

before(conectarBD);
beforeEach(limpiarBD);
after(cerrarBD);

describe('POST /api/auth/login', () => {
    it('autentica con email y responde { user, sessionExpiry } sin token', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA });

        const respuesta = await login({ identifier: CORREO, password: PASSWORD_VALIDA });

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.success, true);
        assert.equal(respuesta.body.data.user.email, CORREO);
        assert.match(respuesta.body.data.user.id, /^[a-zA-Z0-9]{32}$/);
        assert.equal(typeof respuesta.body.data.sessionExpiry, 'number');
        assert.deepEqual(
            Object.keys(respuesta.body.data.user).sort(),
            ['apellido', 'debeCambiarPassword', 'email', 'fotoPerfil', 'id', 'nombre', 'role'].sort()
        );
        // H-05: el cuerpo de Better Auth nunca se reenvía; `token` no puede filtrarse
        assert.equal(JSON.stringify(respuesta.body).includes('token'), false);
        assert.equal(JSON.stringify(respuesta.body).includes('accessToken'), false);
    });

    it('autentica con cédula en minúsculas y la normaliza a mayúsculas', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA });

        const respuesta = await login({ identifier: 'v-1234567', password: PASSWORD_VALIDA });

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.data.user.email, CORREO);
    });

    it('autentica con cédula sin prefijo (solo dígitos)', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA });

        const respuesta = await login({ identifier: '1234567', password: PASSWORD_VALIDA });

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.data.user.id.length, 32);
    });

    it('normaliza el email a minúsculas', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA });

        const respuesta = await login({ identifier: 'ANA@Example.TEST', password: PASSWORD_VALIDA });

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.data.user.email, CORREO);
    });

    it('emite una cookie de sesión HttpOnly, SameSite=Lax, Path=/ y Max-Age=28800', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA });

        const respuesta = await login({ identifier: CORREO, password: PASSWORD_VALIDA });
        const cookie = cookieDeSesion(setCookiesDe(respuesta));

        assert.ok(cookie, 'la respuesta debe incluir la cookie de sesión');
        const atributos = atributosEsperados(cookie);
        assert.equal(atributos.httpOnly, true, 'HttpOnly');
        assert.equal(atributos.sameSite, 'Lax', 'SameSite=Lax');
        assert.equal(atributos.path, '/', 'Path=/');
        assert.equal(atributos.maxAge, MAX_AGE_ESPERADO, 'Max-Age=28800');
        assert.equal(atributos.secure, ESPERA_COOKIE_SEGURA, 'Secure solo con baseURL https');
    });

    it('rechaza credenciales inválidas con un 401 genérico en español', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA });

        const respuesta = await login({ identifier: CORREO, password: 'Incorrecta123' });

        assert.equal(respuesta.status, 401);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.message, 'Credenciales inválidas.');
        assert.equal(respuesta.body.code, 'INVALID_CREDENTIALS');
        // La tabla de mapeo nunca reenvía el mensaje en inglés de la librería
        assert.equal(/invalid|password|user/i.test(respuesta.body.message), false);
        assert.deepEqual(setCookiesDe(respuesta), []);
    });

    it('responde el mismo 401 si el usuario no existe', async () => {
        const respuesta = await login({ identifier: 'nadie@example.test', password: PASSWORD_VALIDA });

        assert.equal(respuesta.status, 401);
        assert.equal(respuesta.body.message, 'Credenciales inválidas.');
        assert.equal(respuesta.body.code, 'INVALID_CREDENTIALS');
    });

    it('rechaza una cuenta inactiva con 403 ACCOUNT_DISABLED solo si la contraseña es correcta', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA, estado: 'inactivo' });

        const respuesta = await login({ identifier: CORREO, password: PASSWORD_VALIDA });

        assert.equal(respuesta.status, 403);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.code, 'ACCOUNT_DISABLED');
        // La sesión recién creada se revoca y no se emite cookie utilizable (R-22)
        assert.deepEqual(setCookiesDe(respuesta), []);
    });

    it('responde el 401 genérico si la cuenta está inactiva y la contraseña es incorrecta', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA, estado: 'inactivo' });

        const respuesta = await login({ identifier: CORREO, password: 'Incorrecta123' });

        // R-22: el estado de la cuenta no se revela sin credenciales válidas
        assert.equal(respuesta.status, 401);
        assert.equal(respuesta.body.message, 'Credenciales inválidas.');
        assert.equal(respuesta.body.code, 'INVALID_CREDENTIALS');
    });
});

describe('rutas fuera del contrato', () => {
    it('responde 404 en /api/auth/refresh y /api/auth/sign-up/email', async () => {
        const refresh = await request(app).post('/api/auth/refresh').send({});
        const signUp = await request(app).post('/api/auth/sign-up/email').send({});

        assert.equal(refresh.status, 404);
        assert.equal(refresh.body.code, 'ROUTE_NOT_FOUND');
        assert.equal(signUp.status, 404);
        assert.equal(signUp.body.code, 'ROUTE_NOT_FOUND');
    });

    it('responde 404 también bajo /api/v1', async () => {
        const refresh = await request(app).post('/api/v1/auth/refresh').send({});
        const signUp = await request(app).post('/api/v1/auth/sign-up/email').send({});

        assert.equal(refresh.status, 404);
        assert.equal(refresh.body.code, 'ROUTE_NOT_FOUND');
        assert.equal(signUp.status, 404);
        assert.equal(signUp.body.code, 'ROUTE_NOT_FOUND');
    });
});
