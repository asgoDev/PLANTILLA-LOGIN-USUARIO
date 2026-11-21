/**
 * db.js — conexión y guardias de la base de datos de pruebas (S8).
 *
 * Las guardias ya no viven aquí: las resuelve `destino-bd.js` con el propósito `tests`
 * (MONGO_URI_TEST definida, base terminada en `_test`, distinta de MONGO_URI y nunca con
 * NODE_ENV=production). Este módulo las evalúa **al importar**, antes de abrir cualquier
 * conexión, y aborta el proceso si no se cumplen: sin base de pruebas no corre ni una
 * aserción.
 *
 * Nunca se imprime la URI, el usuario ni la contraseña: solo el nombre de la base.
 * La conexión se cierra con `cerrarBD()` en el `after` de cada archivo de pruebas.
 */

import mongoose from 'mongoose';

import {
    PROPOSITOS,
    nombreBaseDe,
    resolverDestino,
    verificarConexion,
} from '../../src/infrastructure/database/destino-bd.js';

const AYUDA = [
    'Defina MONGO_URI_TEST en backend/.env apuntando a una base terminada en _test y ejecute:',
    '  cd backend && node --env-file=.env --test --test-concurrency=1 "tests/auth/*.test.js"',
].join('\n');

/** Aborta el proceso de pruebas con un mensaje explícito (nunca con un stack de conexión). */
const abortar = (motivo) => {
    console.error(`\n⛔ Suite de pruebas abortada: ${motivo}\n${AYUDA}\n`);
    process.exit(1);
};

// Guardias en tiempo de importación: sin MONGO_URI_TEST no se ejecuta ni una aserción.
let destino;
try {
    destino = resolverDestino({ proposito: PROPOSITOS.TESTS });
} catch (error) {
    abortar(error.message);
}

/** Conecta a la base de pruebas y confirma el nombre resuelto. */
export const conectarBD = async () => {
    await mongoose.connect(destino.uri, { serverSelectionTimeoutMS: 8000 });

    try {
        verificarConexion(mongoose.connection, destino.nombreBase);
    } catch (error) {
        abortar(error.message);
    }

    await mongoose.connection.db.admin().ping();
};

/** Vacía todas las colecciones existentes (entre pruebas y entre archivos). */
export const limpiarBD = async () => {
    const db = mongoose.connection.db;
    if (!db) return;

    const colecciones = await db.listCollections().toArray();
    await Promise.all(
        colecciones.map((coleccion) => db.collection(coleccion.name).deleteMany({}))
    );
};

/** Cierra la conexión. */
export const cerrarBD = async () => {
    await mongoose.disconnect();
};

export { nombreBaseDe as nombreDeBase };
