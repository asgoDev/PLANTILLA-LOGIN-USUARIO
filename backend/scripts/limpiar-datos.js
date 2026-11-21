/**
 * limpiar-datos.js — vacía los datos de una base de PRUEBAS (S8).
 *
 * Guardias obligatorias, todas comprobadas ANTES de abrir cualquier conexión:
 *   - aborta si `NODE_ENV` es `production`;
 *   - aborta si `MONGO_URI_TEST` no está definida;
 *   - aborta si `MONGO_URI_TEST` es igual a `MONGO_URI` (la base real);
 *   - aborta si el nombre de la base no termina en `_test`.
 *
 * Solo trabaja contra `MONGO_URI_TEST`: la base real nunca se toca, aunque la guardia
 * estuviera mal configurada.
 *
 * La salida son conteos, uno por colección. Nunca se imprime la URI, el usuario ni la
 * contraseña de conexión.
 *
 * Ejecutar con: node --env-file=.env scripts/limpiar-datos.js
 */

import { pathToFileURL } from 'node:url';

import mongoose from 'mongoose';

/**
 * Colecciones que se vacían.
 *
 * Better Auth nombra sus colecciones en singular (`user`, `session`, `account`,
 * `verification`); está verificado en la base de pruebas, donde `sessions` y `accounts`
 * no existen. `users` es la colección heredada de la etapa JWT y `tokenblacklists`
 * también es heredada (la blacklist de tokens ya no existe en el código). `auditorias`
 * es la del módulo de auditoría. Las colecciones inexistentes se informan con `0` y no
 * se crean.
 */
export const COLECCIONES = [
    'user',
    'users',
    'session',
    'account',
    'verification',
    'tokenblacklists',
    'auditorias',
];

/** Nombre de la base a partir de la URI, sin imprimir nunca la URI completa. */
export const nombreDeBase = (uri) => {
    try {
        return new URL(uri).pathname.replace(/^\/+/, '').split('?')[0];
    } catch {
        return '';
    }
};

/**
 * Comprueba las guardias. Lanza un `Error` con el motivo si alguna falla: no termina el
 * proceso por sí misma, para que el CLI decida el código de salida y las pruebas puedan
 * afirmar el mensaje (S8).
 *
 * @param {object} [env] entorno a comprobar (`process.env` por defecto)
 * @returns {string} la URI de pruebas validada
 */
export const verificarGuardias = (env = process.env) => {
    if (env.NODE_ENV === 'production') {
        throw new Error('NODE_ENV=production: la limpieza nunca se ejecuta contra producción.');
    }

    const uriTest = env.MONGO_URI_TEST;
    if (!uriTest) {
        throw new Error('MONGO_URI_TEST no está definida.');
    }

    const uriReal = env.MONGO_URI;
    if (uriReal && uriTest === uriReal) {
        throw new Error('MONGO_URI_TEST es igual a MONGO_URI (la base real).');
    }

    const base = nombreDeBase(uriTest);
    if (!base.endsWith('_test')) {
        throw new Error(`la base de MONGO_URI_TEST ("${base || 'sin nombre'}") no termina en _test.`);
    }

    return uriTest;
};

/**
 * Vacía las colecciones indicadas e informa un conteo por colección.
 *
 * No crea colecciones nuevas: las ausentes se informan con `0` sin llamar a `deleteMany`.
 *
 * @param {import('mongodb').Db} db conexión ya establecida
 * @param {{ colecciones?: string[], log?: (linea: string) => void }} [opciones]
 * @returns {Promise<Record<string, number>>} documentos borrados por colección
 */
export const vaciarColecciones = async (db, { colecciones = COLECCIONES, log = console.log } = {}) => {
    if (!db) throw new Error('No hay conexión a la base de datos.');

    const existentes = new Set(
        (await db.listCollections().toArray()).map((coleccion) => coleccion.name)
    );

    const conteos = {};

    for (const nombre of colecciones) {
        if (!existentes.has(nombre)) {
            conteos[nombre] = 0;
        } else {
            const resultado = await db.collection(nombre).deleteMany({});
            conteos[nombre] = resultado.deletedCount ?? 0;
        }
        log(`  ${nombre}: ${conteos[nombre]}`);
    }

    return conteos;
};

/** ¿Se ejecutó este módulo directamente? */
const esEjecucionDirecta = () => {
    const entrada = process.argv[1];
    if (!entrada) return false;
    return pathToFileURL(entrada).href === import.meta.url;
};

/** Entrada del CLI: guardias, conexión, vaciado y desconexión. */
const main = async () => {
    let uri;
    try {
        uri = verificarGuardias();
    } catch (error) {
        console.error(`\n⛔ Limpieza abortada: ${error.message}\n`);
        console.error('Solo se limpian bases de pruebas: defina MONGO_URI_TEST con una base terminada en _test.');
        process.exit(1);
    }

    try {
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
        console.log(`✅ Conectado a la base de pruebas — base de datos: "${mongoose.connection.name}"`);

        await vaciarColecciones(mongoose.connection.db);
        console.log('\n🎉 Datos de prueba eliminados.');

        await mongoose.disconnect();
        process.exit(0);
    } catch (error) {
        console.error('❌ Error en la limpieza:', error.message);
        await mongoose.disconnect().catch(() => {});
        process.exit(1);
    }
};

if (esEjecucionDirecta()) main();
