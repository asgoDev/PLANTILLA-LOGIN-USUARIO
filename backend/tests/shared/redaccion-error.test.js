/**
 * redaccion-error.test.js — redacción de errores de conexión (T4).
 *
 * Estas pruebas NO tocan ninguna base de datos ni leen el entorno: solo se importa
 * `redactarErrorDeConexion`, que es una función pura de `db.js`.
 *
 * Contrato verificado:
 *   - la salida nunca contiene URI, host, puerto ni credenciales, venga donde venga
 *     el dato (mensaje, `stack`, `name` o `code` del error);
 *   - se conserva la señal de diagnóstico: `error.name` y `error.code` (o, en su
 *     defecto, el código del `reason` del driver);
 *   - la salida es una sola línea, para no volcar stacks en el log.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { redactarErrorDeConexion } from '../../src/infrastructure/database/db.js';

/** Datos de conexión que jamás deben aparecer en el log. */
const URI = 'mongodb+srv://usuario:secreto@cluster.example.net';
const FUGA = /mongodb|srv:\/\/|cluster\.example\.net|secreto|usuario:|27017|:8080/i;

/**
 * Construye un error con forma de fallo del driver: mensaje con host y puerto,
 * stack con la URI, nombre técnico y código.
 */
const errorDeDriver = ({ nombre = 'MongooseServerSelectionError', codigo, reason } = {}) => {
    const error = new Error(`connect ECONNREFUSED cluster.example.net:27017 (${URI})`);
    error.name = nombre;
    error.stack = `MongooseServerSelectionError: connect failed\n    at ${URI}:27017\n    at MongoClient.connect`;
    if (codigo !== undefined) error.code = codigo;
    if (reason) error.reason = reason;
    return error;
};

describe('redactarErrorDeConexion: nunca filtra datos de conexión', () => {
    it('redacta el mensaje y el stack del driver y conserva nombre y código', () => {
        const salida = redactarErrorDeConexion(errorDeDriver({ codigo: 'ECONNREFUSED' }));

        assert.equal(typeof salida, 'string');
        assert.doesNotMatch(salida, FUGA, `la salida no debe filtrar datos de conexión: "${salida}"`);
        assert.match(salida, /MongooseServerSelectionError/);
        assert.match(salida, /ECONNREFUSED/);
    });

    it('devuelve una sola línea, sin stack', () => {
        const salida = redactarErrorDeConexion(errorDeDriver({ codigo: 'ECONNREFUSED' }));

        assert.doesNotMatch(salida, /[\r\n]/, 'un stack volcaría rutas internas en el log');
    });

    it('toma el código del `reason` del driver cuando el error no lo trae', () => {
        const reason = Object.assign(new Error(`connection refused ${URI}:27017`), {
            name: 'MongoNetworkError',
            code: 'ECONNREFUSED',
        });

        const salida = redactarErrorDeConexion(errorDeDriver({ reason }));

        assert.doesNotMatch(salida, FUGA);
        assert.match(salida, /ECONNREFUSED/);
    });

    it('descarta un `name` o un `code` que arrastren datos de conexión', () => {
        const error = errorDeDriver({ nombre: `fallo en ${URI}:27017`, codigo: `${URI}:27017` });

        const salida = redactarErrorDeConexion(error);

        assert.doesNotMatch(salida, FUGA, `la salida no debe filtrar datos de conexión: "${salida}"`);
        assert.match(salida, /Error/);
    });

    it('no lanza con valores vacíos, nulos o que no son errores', () => {
        for (const entrada of [undefined, null, {}, 'texto', 42, []]) {
            const salida = redactarErrorDeConexion(entrada);

            assert.equal(typeof salida, 'string');
            assert.doesNotMatch(salida, /[\r\n]/);
            assert.ok(salida.length > 0, 'un log vacío no ayuda a diagnosticar');
        }
    });
});
