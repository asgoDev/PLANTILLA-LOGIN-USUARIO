/**
 * read-update.test.js — lectura administrativa con ID String y actualización (S2, S3).
 *
 * Presupuesto de rate limiting: 0 inicios de sesión. La sesión del administrador se
 * crea con `entrarComoAdmin`, que usa `sesionDirecta` y no pasa por HTTP, así que
 * `authLimiter` (10 por IP y archivo) queda intacto.
 */

import '../helpers/env.js';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import app from '../../src/server.js';
import { crearUsuario, entrarComoAdmin } from '../helpers/auth.js';

const ADMIN = { email: 'admin@example.test', cedula: 'V-1111111' };

/** Id con la forma correcta (32 alfanuméricos) que no existe. */
const ID_INEXISTENTE = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

let cookieAdmin;
let usuario;

before(conectarBD);
beforeEach(async () => {
    await limpiarBD();
    cookieAdmin = await entrarComoAdmin(ADMIN);
    usuario = await crearUsuario({ email: 'luis@example.test', cedula: 'V-2233445' });
});
after(cerrarBD);

describe('GET /api/users', () => {
    it('lista con paginación y DTO sin _id', async () => {
        const respuesta = await request(app).get('/api/users').set('Cookie', cookieAdmin);

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.success, true);
        assert.equal(respuesta.body.pagination.total, 2);
        assert.equal(respuesta.body.data.every((u) => u._id === undefined), true);
        assert.equal(respuesta.body.data.every((u) => typeof u.id === 'string'), true);
    });

    it('responde 400 INVALID_USER_ID con un id malformado', async () => {
        const respuesta = await request(app).get('/api/users/no-es-un-id').set('Cookie', cookieAdmin);

        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.code, 'INVALID_USER_ID');
    });

    it('responde 404 USER_NOT_FOUND con un id válido que no existe', async () => {
        const respuesta = await request(app)
            .get(`/api/users/${ID_INEXISTENTE}`)
            .set('Cookie', cookieAdmin);

        assert.equal(respuesta.status, 404);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.code, 'USER_NOT_FOUND');
    });

    it('devuelve el usuario por su id String', async () => {
        const respuesta = await request(app)
            .get(`/api/users/${usuario.id}`)
            .set('Cookie', cookieAdmin);

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.data.id, usuario.id);
        assert.equal(respuesta.body.data.cedula, 'V-2233445');
    });
});

describe('PUT /api/users/:id', () => {
    it('rechaza con 400 el campo password', async () => {
        const respuesta = await request(app)
            .put(`/api/users/${usuario.id}`)
            .set('Cookie', cookieAdmin)
            .send({ password: 'OtraClave123' });

        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.errors.some((e) => e.campo === 'password'), true);
    });

    it('rechaza con 400 el campo cedula', async () => {
        const respuesta = await request(app)
            .put(`/api/users/${usuario.id}`)
            .set('Cookie', cookieAdmin)
            .send({ cedula: 'V-9999999' });

        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.errors.some((e) => e.campo === 'cedula'), true);
    });

    it('sigue actualizando los campos permitidos (comportamiento previo)', async () => {
        const respuesta = await request(app)
            .put(`/api/users/${usuario.id}`)
            .set('Cookie', cookieAdmin)
            .send({ telefono: '0412-1234567' });

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.success, true);
        assert.equal(respuesta.body.data.telefono, '0412-1234567');
        assert.equal(respuesta.body.data.id, usuario.id);
    });
});
