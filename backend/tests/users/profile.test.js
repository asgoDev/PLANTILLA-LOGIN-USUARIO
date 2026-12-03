/**
 * profile.test.js — cambio de contraseña propio y perfil sin email (S2, S4, S5, H-07).
 *
 * Presupuesto de rate limiting: 2 inicios de sesión por HTTP (`authLimiter` permite 10)
 * y 3 intentos en `passwordChangeLimiter` (5 permitidos). Las sesiones que solo
 * sirven de fixture se crean con `sesionDirecta`, que no pasa por HTTP; los dos
 * inicios por HTTP son las comprobaciones de contraseña anterior y nueva.
 */

import '../helpers/env.js';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import app from '../../src/server.js';
import {
    PASSWORD_VALIDA,
    cabeceraCookie,
    crearUsuario,
    iniciarSesion,
    sesionDirecta,
    setCookiesDe,
} from '../helpers/auth.js';

const CORREO = 'luis@example.test';
const CEDULA = 'V-2233445';

before(conectarBD);
beforeEach(async () => {
    await limpiarBD();
    await crearUsuario({ email: CORREO, cedula: CEDULA });
});
after(cerrarBD);

describe('PUT /api/profile/password', () => {
    it('cambia la contraseña vía Better Auth y revoca la sesión anterior', async () => {
        const sesion = await sesionDirecta(CORREO);
        assert.notEqual(sesion.cookie, '', 'la fixture debe dejar una cookie de sesión');
        assert.equal(sesion.usuario?.email, CORREO);

        const cambio = await request(app)
            .put('/api/profile/password')
            .set('Cookie', sesion.cookie)
            .send({
                currentPassword: PASSWORD_VALIDA,
                newPassword: 'OtraClave123',
                confirmPassword: 'OtraClave123',
            });

        assert.equal(cambio.status, 200);
        assert.equal(cambio.body.success, true);

        // La cookie renovada ES la sesión activa y se comprueba AQUÍ, antes de volver a
        // iniciar sesión: el hook de sesión única (`session.create.before`) revoca la
        // sesión anterior en cada login nuevo (S1, R-28), así que tras el login de
        // `conNueva` esta cookie ya no puede servir. No es que el cambio cierre la
        // sesión: es que el test abría otra.
        const renovada = cabeceraCookie(setCookiesDe(cambio));
        assert.notEqual(renovada, '');
        const actual = await request(app).get('/api/auth/me').set('Cookie', renovada);
        assert.equal(actual.status, 200);

        // La cookie de la sesión anterior deja de abrir sesión (revocada por el cambio)
        const vieja = await request(app).get('/api/auth/me').set('Cookie', sesion.cookie);
        assert.equal(vieja.status, 401);

        // La contraseña anterior deja de autenticar
        const conVieja = await iniciarSesion(CORREO, PASSWORD_VALIDA);
        assert.equal(conVieja.respuesta.status, 401);

        // La nueva sí, y sin cambio obligatorio pendiente
        const conNueva = await iniciarSesion(CORREO, 'OtraClave123');
        assert.equal(conNueva.respuesta.status, 200);
        assert.equal(conNueva.respuesta.body.data.user.debeCambiarPassword, false);
    });

    it('rechaza con 401 una contraseña actual incorrecta', async () => {
        const sesion = await sesionDirecta(CORREO);

        const cambio = await request(app)
            .put('/api/profile/password')
            .set('Cookie', sesion.cookie)
            .send({
                currentPassword: 'Incorrecta123',
                newPassword: 'OtraClave123',
                confirmPassword: 'OtraClave123',
            });

        assert.equal(cambio.status, 401);
        assert.equal(cambio.body.success, false);
        assert.equal(cambio.body.code, 'INVALID_CURRENT_PASSWORD');
    });

    it('rechaza con 400 una contraseña nueva que no cumple la política (H-07)', async () => {
        const sesion = await sesionDirecta(CORREO);

        const cambio = await request(app)
            .put('/api/profile/password')
            .set('Cookie', sesion.cookie)
            .send({
                currentPassword: PASSWORD_VALIDA,
                newPassword: 'aaaaaaaa',
                confirmPassword: 'aaaaaaaa',
            });

        assert.equal(cambio.status, 400);
        assert.equal(cambio.body.success, false);
    });
});

describe('PUT /api/profile', () => {
    it('rechaza con 400 intentar cambiar el email', async () => {
        const sesion = await sesionDirecta(CORREO);

        const respuesta = await request(app)
            .put('/api/profile')
            .set('Cookie', sesion.cookie)
            .send({ email: 'nuevo@example.test' });

        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.errors.some((e) => e.campo === 'email'), true);
    });

    it('sigue actualizando los campos permitidos (comportamiento previo)', async () => {
        const sesion = await sesionDirecta(CORREO);

        const respuesta = await request(app)
            .put('/api/profile')
            .set('Cookie', sesion.cookie)
            .send({ nombre: 'Luisana' });

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.data.nombre, 'Luisana');
        assert.equal(respuesta.body.data.email, CORREO);
    });
});
