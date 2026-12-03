/**
 * password-policy.test.js — política de contraseñas compartida (S5, H-07, R-27).
 *
 * Prueba sin base de datos: la política es una función pura y la contraseña temporal
 * se genera en memoria. Cubre los dos huecos que el verificador señaló:
 *  - la librería acepta `aaaaaaaa` (H-07), así que la política del dominio debe
 *    rechazarla aquí, antes de cualquier `setUserPassword`;
 *  - cada clase ausente (minúscula, mayúscula, número) produce su mensaje exacto;
 *  - cada contraseña temporal generada cumple la política.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
    MENSAJES_POLITICA_PASSWORD,
    erroresDePoliticaPassword,
    generarPasswordTemporal,
    validatePasswordPolicy,
} from '../../src/shared/security/password.policy.js';

/** Cantidad de contraseñas temporales verificadas en la prueba de generación. */
const MUESTRAS = 50;

describe('política de contraseñas', () => {
    it('rechaza "aaaaaaaa" con 400 INVALID_PASSWORD_POLICY', () => {
        assert.deepEqual(erroresDePoliticaPassword('aaaaaaaa'), [
            MENSAJES_POLITICA_PASSWORD.mayuscula,
            MENSAJES_POLITICA_PASSWORD.numero,
        ]);

        assert.throws(
            () => validatePasswordPolicy('aaaaaaaa'),
            (error) => {
                assert.equal(error.statusCode, 400);
                assert.equal(error.code, 'INVALID_PASSWORD_POLICY');
                assert.equal(error.message, MENSAJES_POLITICA_PASSWORD.mayuscula);
                return true;
            }
        );
    });

    it('exige la longitud mínima de 8 caracteres', () => {
        assert.deepEqual(erroresDePoliticaPassword('Aa1'), [MENSAJES_POLITICA_PASSWORD.longitud]);
        assert.deepEqual(erroresDePoliticaPassword('Aa1aaaaa'), []);
    });

    it('cada clase ausente produce su propio mensaje', () => {
        // Sin minúscula
        assert.deepEqual(erroresDePoliticaPassword('AAAA1111'), [MENSAJES_POLITICA_PASSWORD.minuscula]);
        // Sin mayúscula
        assert.deepEqual(erroresDePoliticaPassword('aaaa1111'), [MENSAJES_POLITICA_PASSWORD.mayuscula]);
        // Sin número
        assert.deepEqual(erroresDePoliticaPassword('AaaaBBBB'), [MENSAJES_POLITICA_PASSWORD.numero]);
    });

    it('acepta una contraseña que cumple las cuatro reglas', () => {
        assert.deepEqual(erroresDePoliticaPassword('Password123'), []);
        assert.equal(validatePasswordPolicy('Password123'), true);
    });

    it('no se rompe con valores que no son texto', () => {
        assert.deepEqual(erroresDePoliticaPassword(undefined), [
            MENSAJES_POLITICA_PASSWORD.longitud,
            MENSAJES_POLITICA_PASSWORD.minuscula,
            MENSAJES_POLITICA_PASSWORD.mayuscula,
            MENSAJES_POLITICA_PASSWORD.numero,
        ]);
        assert.throws(() => validatePasswordPolicy(null), { code: 'INVALID_PASSWORD_POLICY' });
    });

    it(`${MUESTRAS} contraseñas temporales generadas cumplen la política`, () => {
        const generadas = new Set();

        for (let i = 0; i < MUESTRAS; i += 1) {
            const temporal = generarPasswordTemporal();

            assert.equal(typeof temporal, 'string');
            assert.ok(temporal.length >= 8, 'longitud mínima');
            assert.deepEqual(erroresDePoliticaPassword(temporal), []);
            assert.equal(validatePasswordPolicy(temporal), true);
            generadas.add(temporal);
        }

        assert.equal(generadas.size, MUESTRAS, 'cada contraseña temporal es distinta');
    });
});
