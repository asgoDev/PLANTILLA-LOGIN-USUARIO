/**
 * revocation.test.js — sesión única y revocación inmediata al cambiar rol o estado
 * (S1, S4, S6; R-28).
 *
 * Presupuesto de rate limiting: 2 inicios de sesión por HTTP (`authLimiter` permite 10).
 * El administrador y las sesiones que solo sirven de fixture se crean con
 * `sesionDirecta`, que no pasa por HTTP. La única prueba que inicia sesión por HTTP
 * es la de sesión única, porque el login es su objeto.
 */

import '../helpers/env.js';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import app from '../../src/server.js';
import { crearUsuario, entrarComoAdmin, iniciarSesion, sesionDirecta } from '../helpers/auth.js';

const ADMIN = { email: 'admin@example.test', cedula: 'V-1111111' };
const CORREO = 'luis@example.test';
const CEDULA = 'V-2233445';

let cookieAdmin;
let usuario;

const me = (cookie) => request(app).get('/api/auth/me').set('Cookie', cookie);

before(conectarBD);
beforeEach(async () => {
    await limpiarBD();
    cookieAdmin = await entrarComoAdmin(ADMIN);
    usuario = await crearUsuario({ email: CORREO, cedula: CEDULA });
});
after(cerrarBD);

describe('sesión única', () => {
    it('un segundo login invalida la sesión anterior', async () => {
        const primera = await iniciarSesion(CORREO);
        const segunda = await iniciarSesion(CORREO);

        assert.equal(primera.respuesta.status, 200);
        assert.equal(segunda.respuesta.status, 200);

        const conPrimera = await me(primera.cookie);
        assert.equal(conPrimera.status, 401);

        const conSegunda = await me(segunda.cookie);
        assert.equal(conSegunda.status, 200);
        assert.equal(conSegunda.body.data.email, CORREO);
    });
});

describe('revocación al cambiar el rol', () => {
    it('invalida la sesión del usuario en la misma operación', async () => {
        const sesion = await sesionDirecta(CORREO);
        assert.equal((await me(sesion.cookie)).status, 200);

        const cambio = await request(app)
            .put(`/api/users/${usuario.id}`)
            .set('Cookie', cookieAdmin)
            .send({ role: 'admin' });

        assert.equal(cambio.status, 200);
        assert.equal(cambio.body.data.role, 'admin');

        // Sin caché de compuerta y con la sesión borrada: falla de inmediato (S4)
        const despues = await me(sesion.cookie);
        assert.equal(despues.status, 401);
    });
});

describe('revocación al cambiar el estado', () => {
    it('la baja lógica revoca la sesión y la siguiente petición falla sin esperar TTL', async () => {
        const sesion = await sesionDirecta(CORREO);
        assert.equal((await me(sesion.cookie)).status, 200);

        const baja = await request(app)
            .delete(`/api/users/${usuario.id}`)
            .set('Cookie', cookieAdmin);

        assert.equal(baja.status, 200);
        assert.equal(baja.body.data.estado, 'inactivo');

        const despues = await me(sesion.cookie);
        assert.equal(despues.status, 401);

        // El registro sigue ahí, desactivado (borrado lógico)
        const detalle = await request(app)
            .get(`/api/users/${usuario.id}`)
            .set('Cookie', cookieAdmin);
        assert.equal(detalle.status, 200);
        assert.equal(detalle.body.data.estado, 'inactivo');
    });
});
