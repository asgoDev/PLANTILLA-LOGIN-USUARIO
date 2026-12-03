/**
 * limpieza.test.js — ruteo y guardias del script de limpieza (S8, T3).
 *
 * Estas pruebas NO importan `tests/helpers/db.js` a propósito: se ejecutan sin
 * `MONGO_URI_TEST`, igual que el CLI, y comprueban el ruteo de `destino-bd.js` para el
 * propósito `limpieza`, el aborto real en un subproceso y que el vaciado no materialice
 * colecciones ausentes (con una base falsa, sin conexión).
 *
 * La URI nunca se imprime ni se escribe en la salida de ninguna aserción.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PROPOSITOS, resolverDestino } from '../../src/infrastructure/database/destino-bd.js';
import { COLECCIONES, vaciarColecciones } from '../../scripts/limpiar-datos.js';

const ejecutar = promisify(execFile);

/** Raíz de `backend/`, para ejecutar el CLI tal como lo haría el humano. */
const RAIZ_BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const URI_TEST = 'mongodb+srv://usuario:secreto@cluster.example.net/plantilla_test';
const URI_REAL = 'mongodb+srv://usuario:secreto@cluster.example.net/plantilla';

/** Ruteo del propósito `limpieza`: la misma función que usa el CLI. */
const resolverLimpieza = (entorno) =>
    resolverDestino({ proposito: PROPOSITOS.LIMPIEZA, entorno, argv: [] });

describe('guardias del script de limpieza (S8)', () => {
    it('aborta si MONGO_URI_TEST no está definida', () => {
        assert.throws(
            () => resolverLimpieza({ MONGO_URI: URI_REAL }),
            /MONGO_URI_TEST no está definida/,
        );
    });

    it('aborta si MONGO_URI_TEST es igual a MONGO_URI', () => {
        assert.throws(
            () => resolverLimpieza({ MONGO_URI_TEST: URI_REAL, MONGO_URI: URI_REAL }),
            /es igual a MONGO_URI/,
        );
    });

    it('aborta si el nombre de la base no termina en _test', () => {
        assert.throws(
            () => resolverLimpieza({ MONGO_URI_TEST: URI_REAL, MONGO_URI: 'mongodb://otro/otra' }),
            /no termina en _test/,
        );
    });

    it('aborta con NODE_ENV=production', () => {
        assert.throws(
            () => resolverLimpieza({ NODE_ENV: 'production', MONGO_URI_TEST: URI_TEST }),
            /production/,
        );
    });

    it('acepta una URI de pruebas válida y la devuelve para conectarse', () => {
        assert.equal(resolverLimpieza({ MONGO_URI_TEST: URI_TEST }).uri, URI_TEST);
    });

    it('el CLI aborta en un subproceso sin MONGO_URI_TEST y no imprime la URI', async () => {
        const entorno = { ...process.env };
        delete entorno.MONGO_URI_TEST;

        const resultado = await ejecutar(
            process.execPath,
            ['scripts/limpiar-datos.js'],
            { cwd: RAIZ_BACKEND, env: entorno, timeout: 60000 },
        ).then(
            (salida) => ({ codigo: 0, ...salida }),
            (error) => ({ codigo: error.code, stdout: error.stdout, stderr: error.stderr }),
        );

        assert.equal(resultado.codigo, 1, 'el proceso debe salir con error');
        assert.match(String(resultado.stderr), /MONGO_URI_TEST no está definida/);
        assert.doesNotMatch(String(resultado.stdout), /:\s*\d+/, 'no debe imprimir conteos');
        assert.doesNotMatch(String(resultado.stdout) + String(resultado.stderr), /mongodb(\+srv)?:\/\//);
    });

    it('el CLI aborta contra una base que no termina en _test', async () => {
        const entorno = { ...process.env, MONGO_URI_TEST: 'mongodb://127.0.0.1:1/plantilla' };

        const resultado = await ejecutar(
            process.execPath,
            ['scripts/limpiar-datos.js'],
            { cwd: RAIZ_BACKEND, env: entorno, timeout: 60000 },
        ).then(
            (salida) => ({ codigo: 0, ...salida }),
            (error) => ({ codigo: error.code, stdout: error.stdout, stderr: error.stderr }),
        );

        assert.equal(resultado.codigo, 1);
        assert.match(String(resultado.stderr), /no termina en _test/);
        assert.doesNotMatch(String(resultado.stdout), /:\s*\d+/);
    });
});

/**
 * Base falsa: registra qué colecciones se tocan. Si el vaciado creara una colección
 * ausente, aparecería en `borrados` (un `deleteMany` real la materializa).
 */
const baseFalsa = ({ existentes = [], documentos = {} } = {}) => {
    const borrados = [];
    return {
        borrados,
        listCollections: () => ({
            toArray: async () => existentes.map((name) => ({ name })),
        }),
        collection: (nombre) => ({
            deleteMany: async () => {
                borrados.push(nombre);
                return { deletedCount: documentos[nombre] ?? 0 };
            },
        }),
    };
};

describe('vaciado sin conexión: nunca crea colecciones', () => {
    it('solo llama a deleteMany en las colecciones existentes', async () => {
        const db = baseFalsa({
            existentes: ['user', 'session', 'auditorias'],
            documentos: { user: 2, session: 1, auditorias: 5 },
        });
        const lineas = [];

        const conteos = await vaciarColecciones(db, { log: (linea) => lineas.push(String(linea)) });

        assert.deepEqual(db.borrados, ['user', 'session', 'auditorias']);
        assert.equal(conteos.user, 2);
        assert.equal(conteos.session, 1);
        assert.equal(conteos.auditorias, 5);
        for (const legacy of ['users', 'account', 'verification', 'tokenblacklists']) {
            assert.equal(conteos[legacy], 0, `la colección ausente ${legacy} se informa con 0`);
        }
        assert.equal(lineas.length, COLECCIONES.length, 'una línea por colección del contrato');
    });

    it('un barrido completo sobre una base vacía no crea nada', async () => {
        const db = baseFalsa();

        const conteos = await vaciarColecciones(db, { log: () => {} });

        assert.deepEqual(db.borrados, []);
        for (const nombre of COLECCIONES) {
            assert.equal(conteos[nombre], 0);
        }
    });
});
