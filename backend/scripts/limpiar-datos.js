/**
 * limpiar-datos.js — vacía los datos de una base de PRUEBAS (S8).
 *
 * El ruteo lo resuelve `destino-bd.js` con el propósito `limpieza`, antes de abrir
 * cualquier conexión: `MONGO_URI_TEST` definida, distinta de `MONGO_URI` y con la base
 * terminada en `_test`, nunca con `NODE_ENV=production`. Solo se toca esa base: la real
 * nunca se limpia, aunque el entorno estuviera mal configurado.
 *
 * La salida son conteos, uno por colección. Nunca se imprime la URI, el usuario ni la
 * contraseña de conexión.
 *
 * Ejecutar con: node --env-file=.env scripts/limpiar-datos.js
 */

import { pathToFileURL } from 'node:url';

import mongoose from 'mongoose';

import {
    PROPOSITOS,
    resolverDestino,
    verificarConexion,
} from '../src/infrastructure/database/destino-bd.js';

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

/** Entrada del CLI: ruteo, conexión, vaciado y desconexión. */
const main = async () => {
    let destino;
    try {
        destino = resolverDestino({ proposito: PROPOSITOS.LIMPIEZA });
    } catch (error) {
        console.error(`\n⛔ Limpieza abortada: ${error.message}\n`);
        console.error('Solo se limpian bases de pruebas: defina MONGO_URI_TEST con una base terminada en _test.');
        process.exit(1);
    }

    try {
        await mongoose.connect(destino.uri, { serverSelectionTimeoutMS: 8000 });
        verificarConexion(mongoose.connection, destino.nombreBase);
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
