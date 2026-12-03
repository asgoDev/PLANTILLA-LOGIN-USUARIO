/**
 * destino-bd.js — ruteo de base por entorno (S8, S9).
 *
 * Único lugar donde se decide **a qué base apunta cada proceso**. Antes había cuatro
 * copias de esta lógica con reglas distintas y un incidente real: el seed conectaba a
 * `MONGO_URI` sin decir qué base era y sembró el admin en la base real.
 *
 * Invariantes:
 *   - app      → MONGO_URI; prohibido con NODE_ENV=test (la app nunca arranca contra la
 *                base real durante las pruebas).
 *   - tests    → MONGO_URI_TEST, con nombre terminado en `_test`, distinto de MONGO_URI y
 *                prohibido con NODE_ENV=production.
 *   - limpieza → las mismas reglas que tests.
 *   - seed     → MONGO_URI, solo con el flag explícito `--confirmar-base-real` en argv.
 *
 * Módulo puro: no importa mongoose, no abre conexiones, no lee archivos ni el entorno
 * salvo los parámetros recibidos. Los mensajes nombran variables y bases de datos,
 * nunca la URI, el host, el usuario ni la contraseña.
 */

export const PROPOSITOS = {
    APP: 'app',
    TESTS: 'tests',
    SEED: 'seed',
    LIMPIEZA: 'limpieza',
};

/** Flag obligatorio del seed: sin él no se escribe en ninguna base. */
export const FLAG_CONFIRMACION_SEED = '--confirmar-base-real';

/**
 * Nombre de la base a partir del path de la URI. No devuelve credenciales ni el host.
 *
 * @param {unknown} uri cadena de conexión (`mongodb://` o `mongodb+srv://`)
 * @returns {string} el nombre de la base, o `''` si la URI no lo declara o es inválida
 */
export const nombreBaseDe = (uri) => {
    if (typeof uri !== 'string' || !uri.trim()) return '';

    try {
        const { pathname } = new URL(uri);
        // Sin path no hay base; una barra final tampoco nombra ninguna.
        return pathname.replace(/^\/+/, '').replace(/\/+$/, '');
    } catch {
        // Una URI ilegible no declara base: el llamador decide si eso es un error.
        return '';
    }
};

/**
 * Comprueba que la conexión ya abierta resolvió a la base esperada. Cubre el caso en que
 * la URI no declara base y el driver cae en una base por defecto.
 *
 * @param {{ name?: string } | null | undefined} conexion conexión de mongoose o del driver
 * @param {string} nombreBaseEsperado base que se dedujo de la URI
 * @returns {true}
 * @throws {Error} si no hay conexión, si no se puede determinar la base esperada o si
 *   las bases no coinciden
 */
export const verificarConexion = (conexion, nombreBaseEsperado) => {
    if (!conexion || typeof conexion !== 'object') {
        throw new Error(
            'No hay conexión a la base de datos: no se puede verificar el destino de la conexión.'
        );
    }

    if (!nombreBaseEsperado) {
        throw new Error(
            'La cadena de conexión no declara nombre de base de datos: no se puede verificar ' +
            'el destino de la conexión.'
        );
    }

    const resuelta = conexion.name;

    if (!resuelta) {
        throw new Error(
            `La conexión no informa el nombre de la base; se esperaba "${nombreBaseEsperado}".`
        );
    }

    if (resuelta !== nombreBaseEsperado) {
        throw new Error(
            `La conexión resolvió a la base "${resuelta}" pero se esperaba ` +
            `"${nombreBaseEsperado}": revise a qué base apunta la cadena de conexión.`
        );
    }

    return true;
};

/**
 * Resuelve el destino de base para un propósito.
 *
 * @param {object} opciones
 * @param {'app'|'tests'|'seed'|'limpieza'} opciones.proposito
 * @param {Record<string, string|undefined>} [opciones.entorno] entorno a leer (`process.env` por defecto)
 * @param {string[]} [opciones.argv] argumentos del proceso (`process.argv` por defecto)
 * @returns {{ uri: string, nombreBase: string, proposito: string }}
 * @throws {Error} con el motivo, en español y sin datos de conexión
 */
export const resolverDestino = ({ proposito, entorno = process.env, argv = process.argv } = {}) => {
    const leer = (nombre) => (entorno ? entorno[nombre] : undefined);

    if (proposito === PROPOSITOS.APP) {
        if (leer('NODE_ENV') === 'test') {
            throw new Error(
                'NODE_ENV=test: la aplicación no arranca contra la base real durante las ' +
                'pruebas; los tests usan MONGO_URI_TEST a través de tests/helpers/db.js.'
            );
        }

        const uri = leer('MONGO_URI');
        if (!uri) {
            throw new Error(
                'MONGO_URI no está definida: el servidor no puede arrancar sin la cadena de ' +
                'conexión a la base de datos.'
            );
        }

        return { uri, nombreBase: nombreBaseDe(uri), proposito };
    }

    if (proposito === PROPOSITOS.TESTS || proposito === PROPOSITOS.LIMPIEZA) {
        const esLimpieza = proposito === PROPOSITOS.LIMPIEZA;

        if (leer('NODE_ENV') === 'production') {
            throw new Error(
                `NODE_ENV=production: ${esLimpieza ? 'la limpieza' : 'la suite'} nunca se ` +
                'ejecuta contra la base de producción.'
            );
        }

        const uri = leer('MONGO_URI_TEST');
        if (!uri) {
            throw new Error(
                'MONGO_URI_TEST no está definida: defina una base de pruebas terminada en _test.'
            );
        }

        const uriReal = leer('MONGO_URI');
        if (uriReal && uri === uriReal) {
            throw new Error(
                'MONGO_URI_TEST es igual a MONGO_URI (la base real): defina una base de ' +
                'pruebas distinta.'
            );
        }

        const nombreBase = nombreBaseDe(uri);
        if (!nombreBase.endsWith('_test')) {
            throw new Error(
                `la base de MONGO_URI_TEST ("${nombreBase || 'sin nombre'}") no termina en _test.`
            );
        }

        return { uri, nombreBase, proposito };
    }

    if (proposito === PROPOSITOS.SEED) {
        const uri = leer('MONGO_URI');
        if (!uri) {
            throw new Error(
                'MONGO_URI no está definida: defina la cadena de conexión en el entorno ' +
                '(por ejemplo con --env-file=.env) antes de ejecutar el seed.'
            );
        }

        const argumentos = Array.isArray(argv) ? argv : [];
        if (!argumentos.includes(FLAG_CONFIRMACION_SEED)) {
            throw new Error(
                `El seed escribe el administrador de arranque en la base real apuntada por ` +
                `MONGO_URI y exige confirmación explícita: repita el comando agregando ` +
                `${FLAG_CONFIRMACION_SEED}. Un error de entorno, sin este flag, sembraría la ` +
                'base real sin que el operador lo note.'
            );
        }

        return { uri, nombreBase: nombreBaseDe(uri), proposito };
    }

    throw new Error(
        `Propósito de base desconocido: "${String(proposito)}". Valores válidos: ` +
        `${PROPOSITOS.APP}, ${PROPOSITOS.TESTS}, ${PROPOSITOS.SEED}, ${PROPOSITOS.LIMPIEZA}.`
    );
};
