/**
 * limite-identificador.test.js — clave del límite por identificador (R-33, T6).
 *
 * Estas pruebas NO tocan ninguna base de datos ni leen `.env`: solo se importa la
 * función de clave del limitador por identificador de login.
 *
 * Contrato verificado:
 *   - el mismo identificador produce siempre la misma clave, y variantes de
 *     mayúsculas o espacios cuentan como el mismo intento (misma cuenta);
 *   - identificadores distintos producen claves distintas: el límite no agrupa
 *     cuentas ajenas;
 *   - la clave es acotada y no contiene el identificador en claro, así que la
 *     memoria del limitador (o Redis) nunca guarda PII;
 *   - un identificador ausente o basura produce una clave estable y acotada
 *     (`CLAVE_IDENTIFICADOR_AUSENTE`), nunca una clave vacía.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';

import {
    CLAVE_IDENTIFICADOR_AUSENTE,
    authLimiter,
    claveDeIdentificador,
    loginIdentifierLimiter,
} from '../../src/shared/middleware/security.middleware.js';

/** Identificador del atacado en un dominio documental (RFC 2606). */
const CORREO = 'ana@example.test';

/** Cualquier clave válida: prefijo fijo y cuerpo hexadecimal acotado. */
const CLAVE_VALIDA = /^[a-z]+:[0-9a-f]{32}$/;

describe('claveDeIdentificador: mismo identificador, misma clave', () => {
    it('es determinista', () => {
        assert.equal(claveDeIdentificador(CORREO), claveDeIdentificador(CORREO));
    });

    it('ignora mayúsculas y espacios de los extremos', () => {
        const esperada = claveDeIdentificador(CORREO);

        assert.equal(claveDeIdentificador('  ANA@Example.TEST  '), esperada);
        assert.equal(claveDeIdentificador('\tana@example.test\n'), esperada);
    });

    it('devuelve una clave acotada y sin PII', () => {
        const clave = claveDeIdentificador(CORREO);

        assert.match(clave, CLAVE_VALIDA);
        assert.equal(clave.includes('ana'), false, 'la clave no puede contener el identificador');
        assert.equal(clave.includes('example'), false, 'la clave no puede contener el dominio');
        assert.ok(clave.length <= 40, `clave demasiado larga: ${clave.length}`);
    });
});

describe('claveDeIdentificador: identificadores distintos, claves distintas', () => {
    it('separa cuentas diferentes', () => {
        const claves = new Set([
            claveDeIdentificador('ana@example.test'),
            claveDeIdentificador('luis@example.test'),
            claveDeIdentificador('V-1234567'),
            claveDeIdentificador('V-7654321'),
        ]);

        assert.equal(claves.size, 4);
    });

    it('no depende del orden de los intentos', () => {
        const primera = claveDeIdentificador('ana@example.test');
        claveDeIdentificador('luis@example.test');

        assert.equal(claveDeIdentificador('ana@example.test'), primera);
    });
});

describe('claveDeIdentificador: identificador ausente o basura', () => {
    it('usa la clave de fallback, estable y acotada', () => {
        for (const basura of [undefined, null, '', '   ', {}, [], 12345, true, () => {}]) {
            const clave = claveDeIdentificador(basura);

            assert.equal(clave, CLAVE_IDENTIFICADOR_AUSENTE, `basura: ${String(basura)}`);
        }

        assert.ok(CLAVE_IDENTIFICADOR_AUSENTE.length > 0);
        assert.ok(CLAVE_IDENTIFICADOR_AUSENTE.length <= 40);
    });

    it('acota un identificador absurdamente largo', () => {
        // La entrada se trunca: dos valores que solo difieren tras el corte comparten
        // clave, y eso acota el trabajo y el tamaño de la clave en Redis.
        const largo = 'a'.repeat(5000);

        const clave = claveDeIdentificador(largo);

        assert.match(clave, CLAVE_VALIDA);
        assert.equal(clave, claveDeIdentificador(`${largo}b`));
    });
});

/* ────────────────────────────────────────────────────────────────────────── */
/*  Comportamiento del limitador (sin base de datos ni servidor en escucha)   */
/* ────────────────────────────────────────────────────────────────────────── */

/** App mínima: simula un login FALLIDO (401), porque el contador por identificador ignora los exitosos. */
const appCon = (limitador) => {
    const app = express();
    // Mismo criterio que el servidor: un salto confiable detrás del proxy de prueba.
    app.set('trust proxy', 1);
    app.use(express.json());
    app.post('/login', limitador, (_req, res) => res.status(401).json({ ok: false }));
    app.use((error, _req, res, _next) =>
        res.status(error.statusCode ?? 500).json({ code: error.code ?? null }));
    return app;
};

const appIdentificador = appCon(loginIdentifierLimiter);
const appAuth = appCon(authLimiter);

const intentar = (app, identifier, ip = '198.51.100.10') =>
    request(app).post('/login').set('X-Forwarded-For', ip).send({ identifier, password: 'Incorrecta123' });

describe('loginIdentifierLimiter: rotar la IP no multiplica los intentos', () => {
    it('bloquea la misma cuenta tras 10 intentos aunque cambie X-Forwarded-For', async () => {
        const identificador = 'rotacion@example.test';

        for (let intento = 1; intento <= 10; intento += 1) {
            const respuesta = await intentar(appIdentificador, identificador, `198.51.100.${intento}`);
            assert.equal(respuesta.status, 401, `intento ${intento} desde otra IP`);
        }

        const bloqueado = await intentar(appIdentificador, identificador, '203.0.113.50');

        assert.equal(bloqueado.status, 429);
        assert.equal(bloqueado.body.code, 'RATE_LIMITED');
    });

    it('no arrastra el contador a otra cuenta', async () => {
        const respuesta = await intentar(appIdentificador, 'otra@example.test');

        assert.equal(respuesta.status, 401);
    });

    it('no cuenta los cuerpos sin identificador (no bloquea el login de todos)', async () => {
        for (let intento = 1; intento <= 12; intento += 1) {
            const respuesta = await request(appIdentificador).post('/login').send({ password: 'x' });
            assert.equal(respuesta.status, 401, `sin identificador, intento ${intento}`);
        }
    });

    it('authLimiter monta también el límite por identificador', async () => {
        const identificador = 'compuesto@example.test';

        // Se agota el contador de la cuenta por el limitador aislado...
        for (let intento = 1; intento <= 10; intento += 1) {
            assert.equal((await intentar(appIdentificador, identificador)).status, 401);
        }
        assert.equal((await intentar(appIdentificador, identificador)).status, 429);

        // ...y el middleware compuesto, con el contador por IP todavía intacto, rechaza.
        const respuesta = await intentar(appAuth, identificador);

        assert.equal(respuesta.status, 429);
        assert.equal(respuesta.body.code, 'RATE_LIMITED');
    });
});

describe('authLimiter conserva lo que ya funcionaba', () => {
    it('sigue limitando 10 intentos por IP aunque el identificador cambie', async () => {
        const ip = '203.0.113.77';

        for (let intento = 1; intento <= 10; intento += 1) {
            const respuesta = await intentar(appAuth, `cuenta-${intento}@example.test`, ip);
            assert.equal(respuesta.status, 401, `intento ${intento} desde la misma IP`);
        }

        const bloqueado = await intentar(appAuth, 'cuenta-11@example.test', ip);

        assert.equal(bloqueado.status, 429);
        assert.equal(bloqueado.body.code, 'RATE_LIMITED');
    });

    it('no cuenta los cuerpos de recuperación (sin `identifier`)', async () => {
        for (let intento = 1; intento <= 12; intento += 1) {
            const respuesta = await request(appAuth)
                .post('/login')
                .set('X-Forwarded-For', `203.0.113.${100 + intento}`)
                .send({ email: 'ana@example.test' });

            assert.equal(respuesta.status, 401, `cuerpo sin identifier, intento ${intento}`);
        }
    });
});
