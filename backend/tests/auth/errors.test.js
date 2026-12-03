/**
 * errors.test.js — mapeo de errores al envelope del contrato (§3.1, S3).
 *
 * Cubre las dos rutas por las que un error de Better Auth llega al cliente:
 *  1. `asResponse: true` → el wrapper lee `{ code }` y usa la tabla (login).
 *  2. `APIError` lanzado por `auth.api` → lo mapea `errorHandler`.
 *
 * Ningún mensaje en inglés de la librería puede llegar al cliente.
 */

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { APIError } from 'better-auth/api';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import app from '../../src/server.js';
import errorHandler from '../../src/shared/middleware/errorHandler.js';
import { mapearErrorBetterAuth } from '../../src/shared/errors/betterAuthErrorMap.js';
import { PASSWORD_VALIDA, crearUsuario } from '../helpers/auth.js';

const CORREO = 'ana@example.test';
const CEDULA = 'V-1234567';

before(conectarBD);
beforeEach(limpiarBD);
after(cerrarBD);

describe('errorHandler con APIError de Better Auth', () => {
    /** App mínima con el manejador real: no hay ruta de producto que lance APIError en T1. */
    const appConError = (codigo, status) => {
        const mini = express();
        mini.get('/falla', (_req, _res, next) => {
            next(APIError.from(status, { code: codigo, message: 'Invalid email or password' }));
        });
        mini.use(errorHandler);
        return mini;
    };

    it('traduce INVALID_EMAIL_OR_PASSWORD a 401 INVALID_CREDENTIALS en español', async () => {
        const respuesta = await request(appConError('INVALID_EMAIL_OR_PASSWORD', 'UNAUTHORIZED')).get('/falla');

        assert.equal(respuesta.status, 401);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.code, 'INVALID_CREDENTIALS');
        assert.equal(respuesta.body.message, 'Credenciales inválidas.');
    });

    it('no filtra el mensaje en inglés de un código desconocido', async () => {
        const respuesta = await request(appConError('CODIGO_INEXISTENTE', 'BAD_REQUEST')).get('/falla');

        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.code, 'AUTH_ERROR');
        assert.equal(/invalid|error|user/i.test(respuesta.body.message), false);
    });
});

describe('tabla de mapeo', () => {
    it('conserva el status 4xx de un código desconocido y usa un mensaje propio', () => {
        const mapeado = mapearErrorBetterAuth('DESCONOCIDO', 409);

        assert.equal(mapeado.status, 409);
        assert.equal(mapeado.code, 'AUTH_ERROR');
        assert.equal(typeof mapeado.message, 'string');
    });

    it('mapea BANNED_USER a ACCOUNT_DISABLED', () => {
        const mapeado = mapearErrorBetterAuth('BANNED_USER');

        assert.equal(mapeado.status, 403);
        assert.equal(mapeado.code, 'ACCOUNT_DISABLED');
    });

    it('conserva un 5xx como 500 AUTH_INTERNAL_ERROR, también con código conocido', () => {
        const desconocido = mapearErrorBetterAuth('CODIGO_DESCONOCIDO', 500);
        assert.equal(desconocido.status, 500);
        assert.equal(desconocido.code, 'AUTH_INTERNAL_ERROR');
        assert.equal(desconocido.message, 'Error interno del servidor.');

        const conocido = mapearErrorBetterAuth('FAILED_TO_GET_SESSION', 503);
        assert.equal(conocido.status, 500);
        assert.equal(conocido.code, 'AUTH_INTERNAL_ERROR');
    });

    it('mapea el registro deshabilitado a 404 ROUTE_NOT_FOUND', () => {
        const mapeado = mapearErrorBetterAuth('EMAIL_PASSWORD_SIGN_UP_DISABLED');

        assert.equal(mapeado.status, 404);
        assert.equal(mapeado.code, 'ROUTE_NOT_FOUND');
    });
});

describe('envelope en los wrappers', () => {
    it('devuelve 400 con errors[] cuando falla la validación Zod', async () => {
        await crearUsuario({ email: CORREO, cedula: CEDULA });

        const respuesta = await request(app)
            .post('/api/auth/login')
            .send({ identifier: CORREO, password: 'corta' });

        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.message, 'Error de validación');
        assert.equal(Array.isArray(respuesta.body.errors), true);
        assert.equal(respuesta.body.errors[0].campo, 'password');
    });

    it('devuelve 400 con envelope cuando el identificador no es email ni cédula', async () => {
        const respuesta = await request(app)
            .post('/api/auth/login')
            .send({ identifier: 'sin-formato', password: PASSWORD_VALIDA });

        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.errors[0].campo, 'identifier');
    });

    it('devuelve 401 con envelope en una ruta autenticada sin cookie', async () => {
        const respuesta = await request(app).get('/api/auth/me');

        assert.equal(respuesta.status, 401);
        assert.deepEqual(Object.keys(respuesta.body).sort(), ['code', 'message', 'success']);
        assert.equal(respuesta.body.success, false);
    });

    it('devuelve 404 con envelope en una ruta inexistente', async () => {
        const respuesta = await request(app).get('/api/auth/no-existe');

        assert.equal(respuesta.status, 404);
        assert.equal(respuesta.body.code, 'ROUTE_NOT_FOUND');
        assert.equal(respuesta.body.message, 'Ruta no encontrada.');
    });
});
