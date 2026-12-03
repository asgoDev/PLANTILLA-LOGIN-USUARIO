/**
 * error-handler-log.test.js — política de registro del manejador de errores (S11).
 *
 * Un 401 de `/auth/me` sin cookie es el flujo normal de "no hay sesión", no una
 * anomalía: debe poder resolverse sin ensuciar la consola con un stack. Los 5xx y
 * los errores no controlados conservan el registro ruidoso.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import AppError from '../../src/shared/errors/AppError.js';
import errorHandler, { esErrorEsperado } from '../../src/shared/middleware/errorHandler.js';

const REQ = { method: 'GET', originalUrl: '/api/auth/me' };

const crearRes = () => {
    const salida = { statusCode: null, body: null };
    return {
        salida,
        status(code) {
            salida.statusCode = code;
            return this;
        },
        json(body) {
            salida.body = body;
            return this;
        },
    };
};

/** Captura lo que el handler escribe por consola durante una invocación. */
const ejecutarCapturando = (error) => {
    const registros = { error: [], log: [] };
    const errorOriginal = console.error;
    const logOriginal = console.log;

    console.error = (...args) => registros.error.push(args);
    console.log = (...args) => registros.log.push(args);

    try {
        const res = crearRes();
        errorHandler(error, REQ, res, () => {});
        return { ...registros, res };
    } finally {
        console.error = errorOriginal;
        console.log = logOriginal;
    }
};

describe('política de registro de errores', () => {
    let entornoOriginal;

    beforeEach(() => {
        entornoOriginal = process.env.NODE_ENV;
        // El módulo fija IS_PRODUCTION al importarse, así que la prueba se enfoca
        // en el modo de desarrollo, que es donde corren la suite y el smoke local.
        delete process.env.NODE_ENV;
    });

    afterEach(() => {
        if (entornoOriginal === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = entornoOriginal;
    });

    it('clasifica como esperados los 4xx operacionales y los errores de validación', () => {
        assert.equal(esErrorEsperado(new AppError('sin sesión', 401, 'AUTH_TOKEN_MISSING')), true);
        assert.equal(esErrorEsperado(new AppError('sin permiso', 403, 'FORBIDDEN')), true);
        assert.equal(esErrorEsperado({ name: 'ZodError', errors: [] }), true);
        assert.equal(esErrorEsperado({ name: 'CastError' }), true);
        assert.equal(esErrorEsperado({ code: 11000 }), true);
        assert.equal(
            esErrorEsperado({ name: 'APIError', statusCode: 401, body: { code: 'UNAUTHORIZED' } }),
            true,
        );
    });

    it('no clasifica como esperados los 5xx ni los fallos desconocidos', () => {
        assert.equal(esErrorEsperado(new AppError('interno', 500, 'X')), false);
        assert.equal(
            esErrorEsperado({ name: 'APIError', statusCode: 503, body: { code: 'X' } }),
            false,
        );
        assert.equal(esErrorEsperado(new Error('boom')), false);

        // `AppError` nace operacional; solo deja de serlo si alguien lo marca a mano.
        const noOperable = new AppError('no operable', 400, 'X');
        noOperable.isOperational = false;
        assert.equal(esErrorEsperado(noOperable), false);
    });

    it('responde 401 sin escribir el stack en consola', () => {
        const { error, log, res } = ejecutarCapturando(
            new AppError('Acceso denegado. No se proporcionó sesión.', 401, 'AUTH_TOKEN_MISSING'),
        );

        assert.equal(res.salida.statusCode, 401);
        assert.equal(res.salida.body.code, 'AUTH_TOKEN_MISSING');
        assert.equal(error.length, 0, 'un 4xx esperado no debe escribir con console.error');
        assert.equal(log.length, 1, 'debe dejar una línea silenciosa de trazabilidad');
        assert.match(String(log[0][0]), /^· 401 \[GET\] \/api\/auth\/me AUTH_TOKEN_MISSING$/);
    });

    it('responde 500 y sí escribe el error en consola', () => {
        const { error, res } = ejecutarCapturando(new Error('fallo inesperado'));

        assert.equal(res.salida.statusCode, 500);
        assert.equal(error.length, 1, 'un 5xx debe registrarse');
        assert.equal(error[0][0], '❌ [GET] /api/auth/me');
    });
});
