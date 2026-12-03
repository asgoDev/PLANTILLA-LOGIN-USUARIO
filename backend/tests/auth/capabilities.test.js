/**
 * capabilities.test.js — capacidades públicas de la costura de correo (S2, S5, R-32).
 *
 * Con `AUTH_EMAIL_ENABLED=false` (fijado por `helpers/env.js`): `capabilities`
 * publica el flag apagado y las rutas de recuperación no existen (404).
 *
 * Sin inicios de sesión: no consume `authLimiter`.
 */

import '../helpers/env.js';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import app from '../../src/server.js';
import EmailService, { recuperacionAutoservicioDisponible } from '../../src/shared/email/email.service.js';
import NullEmailTransport from '../../src/shared/email/null.email-transport.js';

/** ¿La ruta de recuperación está montada de verdad? (404 ROUTE_NOT_FOUND = no) */
const rutaMontada = async (ruta) => {
    const respuesta = await request(app).post(`/api/auth/${ruta}`).send({});
    return !(respuesta.status === 404 && respuesta.body.code === 'ROUTE_NOT_FOUND');
};

before(conectarBD);
beforeEach(limpiarBD);
after(cerrarBD);

describe('GET /api/auth/capabilities', () => {
    it('publica el flag del servidor sin autenticación y sin PII', async () => {
        const respuesta = await request(app).get('/api/auth/capabilities');

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.success, true);
        assert.deepEqual(respuesta.body.data, { emailEnabled: false, recoveryEnabled: false });
    });

    it('responde igual bajo el alias /api/v1', async () => {
        const respuesta = await request(app).get('/api/v1/auth/capabilities');

        assert.equal(respuesta.status, 200);
        assert.deepEqual(respuesta.body.data, { emailEnabled: false, recoveryEnabled: false });
    });
});

describe('rutas de recuperación con el flag apagado', () => {
    it('responde 404 en forgot-password y reset-password', async () => {
        const olvido = await request(app)
            .post('/api/auth/forgot-password')
            .send({ email: 'luis@example.test' });
        const reseteo = await request(app)
            .post('/api/auth/reset-password')
            .send({ token: 'x', password: 'Password123' });

        assert.equal(olvido.status, 404);
        assert.equal(olvido.body.code, 'ROUTE_NOT_FOUND');
        assert.equal(reseteo.status, 404);
        assert.equal(reseteo.body.code, 'ROUTE_NOT_FOUND');
    });

    it('la capacidad publicada y el montaje real coinciden (R-32)', async () => {
        const capacidades = await request(app).get('/api/auth/capabilities');
        assert.equal(capacidades.status, 200);

        const publicado = capacidades.body.data.recoveryEnabled;
        const montado = (await rutaMontada('forgot-password')) && (await rutaMontada('reset-password'));

        assert.equal(typeof publicado, 'boolean');
        assert.equal(
            publicado,
            montado,
            'recoveryEnabled debe describir exactamente si forgot-password/reset-password están montadas'
        );
        assert.equal(publicado, false, 'sin transporte real de correo no se anuncia recuperación');
    });
});

describe('fuente única de la recuperación autoservicio', () => {
    it('con el flag activo pero transporte nulo, la capacidad sigue siendo false', () => {
        const servicio = new EmailService({
            transport: new NullEmailTransport(),
            emailEnabled: true,
        });

        assert.equal(servicio.enabled, true, 'el flag sí está activo');
        assert.equal(servicio.transporteReal, false, 'el transporte nulo no entrega');
        assert.deepEqual(servicio.capacidades(), { emailEnabled: true, recoveryEnabled: false });
    });

    it('solo habilita la recuperación con transporte real y manejadores presentes', () => {
        const real = new EmailService({
            transport: { nombre: 'smtp', enviar: async () => ({ enviado: true }) },
            emailEnabled: true,
        });
        const controlador = {
            forgotPassword: async () => {},
            resetPassword: async () => {},
        };

        assert.equal(recuperacionAutoservicioDisponible(real, controlador), true);
        assert.equal(recuperacionAutoservicioDisponible(real, {}), false, 'sin manejadores no se monta');
        assert.equal(
            recuperacionAutoservicioDisponible(new EmailService({ transport: new NullEmailTransport(), emailEnabled: true }), controlador),
            false,
            'sin transporte real no se monta'
        );
    });
});
