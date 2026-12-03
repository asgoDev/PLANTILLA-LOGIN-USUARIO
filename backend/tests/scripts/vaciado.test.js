/**
 * vaciado.test.js — vaciado efectivo de las colecciones del contrato (S8).
 *
 * Corre contra `MONGO_URI_TEST` y comprueba que el script borra las colecciones de
 * Better Auth y de auditoría informando solo conteos, sin crear colecciones vacías y
 * sin imprimir la URI.
 */

import '../helpers/env.js';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import mongoose from 'mongoose';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import { crearUsuario, entrarComoAdmin } from '../helpers/auth.js';
import { COLECCIONES, vaciarColecciones } from '../../scripts/limpiar-datos.js';

before(conectarBD);
beforeEach(limpiarBD);
after(cerrarBD);

describe('vaciado de colecciones', () => {
    it('vacía las colecciones del contrato e imprime solo conteos', async () => {
        await entrarComoAdmin({ email: 'admin@example.test', cedula: 'V-1111111' });
        await crearUsuario({ email: 'luis@example.test', cedula: 'V-2233445' });

        const lineas = [];
        const coleccionesAntes = (await mongoose.connection.db.listCollections().toArray())
            .map((c) => c.name);
        const conteos = await vaciarColecciones(mongoose.connection.db, {
            log: (linea) => lineas.push(String(linea)),
        });

        assert.equal(conteos.user, 2, 'los usuarios viven en la colección canónica `user`');
        assert.equal(conteos.account >= 2, true, 'cada usuario tiene su credencial en `account`');
        assert.equal(conteos.session >= 1, true, 'las sesiones viven en `session`');
        assert.equal(typeof conteos.auditorias, 'number');
        for (const coleccion of COLECCIONES) {
            assert.equal(typeof conteos[coleccion], 'number', `debe informar el conteo de ${coleccion}`);
        }

        assert.equal(lineas.length, COLECCIONES.length, 'una línea por colección');
        for (const linea of lineas) {
            assert.match(linea, /^\s*[\w]+: \d+$/, `solo conteos, ni URIs: "${linea}"`);
        }
        assert.doesNotMatch(lineas.join('\n'), /mongodb(\+srv)?:\/\//);

        assert.equal(await mongoose.connection.db.collection('user').countDocuments(), 0);
        assert.equal(await mongoose.connection.db.collection('session').countDocuments(), 0);
        assert.equal(await mongoose.connection.db.collection('account').countDocuments(), 0);

        // Vaciar no crea colecciones: el conjunto solo puede encogerse o quedarse igual
        const coleccionesDespues = (await mongoose.connection.db.listCollections().toArray())
            .map((c) => c.name);
        for (const nombre of coleccionesDespues) {
            assert.equal(
                coleccionesAntes.includes(nombre),
                true,
                `no debe crear la colección ${nombre}`,
            );
        }
        assert.equal(conteos.sessions, undefined, '`sessions` no existe: Better Auth usa `session`');
        assert.equal(conteos.accounts, undefined, '`accounts` no existe: Better Auth usa `account`');
    });
});
