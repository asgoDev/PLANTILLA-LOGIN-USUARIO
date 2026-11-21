/**
 * id-shape.test.js — forma del id de usuario (S3, H-01).
 *
 * El id lo emite Better Auth con `advanced.database.generateId`: 32 caracteres
 * alfanuméricos. El guardián de forma conserva el 400 `INVALID_USER_ID` del contrato
 * y, sobre todo, un id malformado NUNCA llega a la base de datos.
 *
 * Prueba sin base de datos: en este archivo no se abre ninguna conexión y el
 * repositorio rechaza antes de consultar, así que si llegara a consultar, la prueba
 * fallaría al quedarse esperando el buffer de Mongoose.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import UserRepository, { esIdUsuarioValido } from '../../src/modules/users/user.repository.js';

/** Id con la forma correcta (32 alfanuméricos). */
const ID_VALIDO = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

describe('guardián de forma del id', () => {
    it('acepta 32 caracteres alfanuméricos', () => {
        assert.equal(esIdUsuarioValido(ID_VALIDO), true);
        assert.equal(esIdUsuarioValido('A1B2C3D4E5F60718293A4B5C6D7E8F90'), true, 'mayúsculas también');
        assert.equal(esIdUsuarioValido('0123456789abcdef0123456789abcdef'), true);
    });

    it('rechaza un ObjectId de 24 caracteres', () => {
        assert.equal(esIdUsuarioValido('a1b2c3d4e5f60718293a4b5c'), false);
        assert.equal(esIdUsuarioValido('507f1f77bcf86cd799439011'), false);
    });

    it('rechaza longitudes distintas de 32', () => {
        assert.equal(esIdUsuarioValido(ID_VALIDO.slice(0, 31)), false, '31 caracteres');
        assert.equal(esIdUsuarioValido(`${ID_VALIDO}a`), false, '33 caracteres');
        assert.equal(esIdUsuarioValido(''), false, 'cadena vacía');
    });

    it('rechaza valores que no son texto', () => {
        assert.equal(esIdUsuarioValido(undefined), false);
        assert.equal(esIdUsuarioValido(null), false);
        assert.equal(esIdUsuarioValido(12345), false);
        assert.equal(esIdUsuarioValido({ id: ID_VALIDO }), false);
    });

    it('rechaza caracteres fuera del alfabeto alfanumérico', () => {
        assert.equal(esIdUsuarioValido('a1b2c3d4e5f60718293a4b5c6d7e8f9-'), false);
        assert.equal(esIdUsuarioValido('a1b2c3d4e5f60718293a4b5c6d7e8f9 '), false);
    });
});

describe('repositorio: el id malformado no llega a la base de datos', () => {
    const repositorio = new UserRepository();

    const espera400 = async (llamada) => {
        await assert.rejects(llamada, (error) => {
            assert.equal(error.statusCode, 400);
            assert.equal(error.code, 'INVALID_USER_ID');
            assert.equal(error.message, 'ID de usuario inválido o no provisto.');
            return true;
        });
    };

    it('findById rechaza con 400 INVALID_USER_ID antes de consultar', async () => {
        await espera400(() => repositorio.findById('no-es-un-id'));
        await espera400(() => repositorio.findById('507f1f77bcf86cd799439011'));
        await espera400(() => repositorio.findById(undefined));
    });

    it('findByIdAndUpdate rechaza con 400 INVALID_USER_ID antes de consultar', async () => {
        await espera400(() => repositorio.findByIdAndUpdate('no-es-un-id', { estado: 'inactivo' }));
    });
});
