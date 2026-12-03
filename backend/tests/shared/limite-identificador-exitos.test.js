/**
 * limite-identificador-exitos.test.js — el límite por identificador mide ataques,
 * no uso legítimo (R-33, T6).
 *
 * La revisión de T6 marcó que el contador por identificador sumaba también los
 * logins exitosos: once inicios de sesión correctos en 15 minutos bloqueaban la
 * cuenta. El límite debe contar solo los intentos fallidos.
 *
 * Sin base de datos ni `.env`: se monta el limitador real sobre una app mínima.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';

import { loginIdentifierLimiter } from '../../src/shared/middleware/security.middleware.js';

/** App mínima: la ruta responde 200 si el cuerpo pide éxito y 401 si no. */
const crearApp = () => {
    const app = express();
    app.use(express.json());
    app.post('/login', loginIdentifierLimiter, (req, res) => {
        if (req.body?.exito === true) {
            return res.status(200).json({ ok: true });
        }
        return res.status(401).json({ ok: false });
    });

    // El limitador corta con `next(AppError)`; sin este manejador Express devolvería 500.
    app.use((err, _req, res, _next) => {
        res.status(err.statusCode ?? 500).json({ code: err.code ?? null, message: err.message });
    });

    return app;
};

const intentar = (app, identifier, exito) =>
    request(app).post('/login').send({ identifier, exito });

describe('límite por identificador: los logins exitosos no consumen el presupuesto', () => {
    it('permite más de diez inicios de sesión correctos seguidos', async () => {
        const app = crearApp();
        const identificador = 'uso-normal@example.test';

        for (let intento = 0; intento < 12; intento += 1) {
            const respuesta = await intentar(app, identificador, true);
            assert.equal(respuesta.status, 200, `el intento ${intento + 1} debía pasar`);
        }
    });

    it('bloquea después de diez intentos fallidos con la misma cuenta', async () => {
        const app = crearApp();
        const identificador = 'atacada@example.test';

        for (let intento = 0; intento < 10; intento += 1) {
            const respuesta = await intentar(app, identificador, false);
            assert.equal(respuesta.status, 401, `el intento fallido ${intento + 1} debía contar`);
        }

        const bloqueada = await intentar(app, identificador, false);
        assert.equal(bloqueada.status, 429);
        assert.equal(bloqueada.body.code, 'RATE_LIMITED');
    });

    it('no bloquea cuentas ajenas al ataque', async () => {
        const app = crearApp();
        const atacada = 'una-cuenta@example.test';
        const otra = 'otra-cuenta@example.test';

        for (let intento = 0; intento < 10; intento += 1) {
            await intentar(app, atacada, false);
        }

        const respuesta = await intentar(app, otra, true);
        assert.equal(respuesta.status, 200, 'el límite es por cuenta, no global');
    });
});
