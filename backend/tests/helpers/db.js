/**
 * db.js — conexión y guardias de la base de datos de pruebas (S8).
 *
 * Guardias obligatorias, verificadas **al importar** este módulo (antes de abrir
 * cualquier conexión):
 *   - aborta si `NODE_ENV` es `production`;
 *   - aborta si `MONGO_URI_TEST` no está definida;
 *   - aborta si `MONGO_URI_TEST` es igual a `MONGO_URI` (la base real);
 *   - aborta si el nombre de la base no termina en `_test`.
 *
 * Nunca se imprime la URI, el usuario ni la contraseña: solo el nombre de la base.
 * La conexión se cierra con `cerrarBD()` en el `after` de cada archivo de pruebas.
 */

import mongoose from 'mongoose';

const AYUDA = [
    'Defina MONGO_URI_TEST en backend/.env apuntando a una base terminada en _test y ejecute:',
    '  cd backend && node --env-file=.env --test --test-concurrency=1 "tests/auth/*.test.js"',
].join('\n');

/** Nombre de la base a partir de la URI. Nunca se imprime la URI completa. */
const nombreDeBase = (uri) => {
    try {
        return new URL(uri).pathname.replace(/^\/+/, '').split('?')[0];
    } catch {
        return '';
    }
};

/** Aborta el proceso de pruebas con un mensaje explícito (nunca con un stack de conexión). */
const abortar = (motivo) => {
    console.error(`\n⛔ Suite de pruebas abortada: ${motivo}\n${AYUDA}\n`);
    process.exit(1);
};

const verificarGuardias = () => {
    if (process.env.NODE_ENV === 'production') {
        abortar('NODE_ENV=production: la suite nunca se ejecuta contra producción.');
    }

    const uriTest = process.env.MONGO_URI_TEST;
    if (!uriTest) {
        abortar('MONGO_URI_TEST no está definida.');
    }

    const uriReal = process.env.MONGO_URI;
    if (uriReal && uriTest === uriReal) {
        abortar('MONGO_URI_TEST es igual a MONGO_URI (la base real).');
    }

    const base = nombreDeBase(uriTest);
    if (!base.endsWith('_test')) {
        abortar(`la base de MONGO_URI_TEST ("${base || 'sin nombre'}") no termina en _test.`);
    }
};

// Guardias en tiempo de importación: sin MONGO_URI_TEST no se ejecuta ni una aserción.
verificarGuardias();

/** Conecta a la base de pruebas y confirma el nombre resuelto. */
export const conectarBD = async () => {
    await mongoose.connect(process.env.MONGO_URI_TEST, { serverSelectionTimeoutMS: 8000 });

    const base = mongoose.connection.name;
    if (!base?.endsWith('_test')) {
        abortar(`la conexión resolvió a la base "${base ?? 'desconocida'}", que no termina en _test.`);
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

export { nombreDeBase };
