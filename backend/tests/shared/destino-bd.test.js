/**
 * destino-bd.test.js — matriz completa del ruteo de base por entorno (S8, T3).
 *
 * Estas pruebas NO tocan ninguna base de datos: `destino-bd.js` es puro, recibe el
 * entorno y el argv como parámetros y nunca imprime ni devuelve credenciales.
 *
 * Contrato verificado:
 *   - app      → MONGO_URI, y jamás con NODE_ENV=test;
 *   - tests    → MONGO_URI_TEST, base terminada en _test, distinta de MONGO_URI y
 *                nunca con NODE_ENV=production;
 *   - limpieza → las mismas reglas que tests;
 *   - seed     → MONGO_URI más el flag explícito `--confirmar-base-real`.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
    PROPOSITOS,
    nombreBaseDe,
    resolverDestino,
    verificarConexion,
} from '../../src/infrastructure/database/destino-bd.js';

/** URI real de ejemplo: contiene usuario, contraseña y host para probar que no se filtran. */
const URI_REAL = 'mongodb+srv://usuario:secreto@cluster.example.net/plantilla';
/** URI de pruebas válida: misma cuenta, base terminada en `_test`. */
const URI_TEST = 'mongodb+srv://usuario:secreto@cluster.example.net/plantilla_test';

/** Ningún mensaje de error puede contener la URI, el host, el usuario ni la contraseña. */
const FUGA = /mongodb|cluster\.example\.net|secreto|usuario:/;

const ARGV_SEED = ['node', 'scripts/seed.js'];
const ARGV_CONFIRMADO = ['node', 'scripts/seed.js', '--confirmar-base-real'];

const resolver = (proposito, entorno, argv = ['node', 'scripts/limpiar-datos.js']) =>
    resolverDestino({ proposito, entorno, argv });

/** Devuelve el error lanzado por `fn` o falla si no lanzó nada. */
const capturar = (fn) => {
    try {
        fn();
    } catch (error) {
        return error;
    }
    assert.fail('debía lanzar un Error con el motivo del rechazo');
};

/** Aserción común: el mensaje informa el problema y no revela datos de conexión. */
const verificarMensajeSeguro = (error, patron) => {
    assert.ok(error instanceof Error, 'debe lanzar un Error');
    assert.match(error.message, patron);
    assert.doesNotMatch(error.message, FUGA, `el mensaje no debe filtrar la URI: "${error.message}"`);
};

describe('PROPOSITOS', () => {
    it('declara los cuatro propósitos del ruteo', () => {
        assert.deepEqual(PROPOSITOS, {
            APP: 'app',
            TESTS: 'tests',
            SEED: 'seed',
            LIMPIEZA: 'limpieza',
        });
    });
});

describe('resolverDestino: propósito "app"', () => {
    it('acepta MONGO_URI y devuelve la base de destino', () => {
        const destino = resolver(PROPOSITOS.APP, { MONGO_URI: URI_REAL });

        assert.equal(destino.uri, URI_REAL);
        assert.equal(destino.nombreBase, 'plantilla');
        assert.equal(destino.proposito, PROPOSITOS.APP);
    });

    it('rechaza si MONGO_URI no está definida', () => {
        const error = capturar(() => resolver(PROPOSITOS.APP, {}));
        verificarMensajeSeguro(error, /MONGO_URI no está definida/);
    });

    it('rechaza con NODE_ENV=test aunque MONGO_URI exista: la app no arranca en pruebas', () => {
        const error = capturar(() =>
            resolver(PROPOSITOS.APP, {
                NODE_ENV: 'test',
                MONGO_URI: URI_REAL,
                MONGO_URI_TEST: URI_TEST,
            })
        );

        verificarMensajeSeguro(error, /NODE_ENV=test/);
        assert.match(error.message, /MONGO_URI_TEST/, 'debe indicar qué variable usar en pruebas');
    });
});

for (const proposito of [PROPOSITOS.TESTS, PROPOSITOS.LIMPIEZA]) {
    describe(`resolverDestino: propósito "${proposito}"`, () => {
        it('acepta MONGO_URI_TEST distinta de MONGO_URI y terminada en _test', () => {
            const destino = resolver(proposito, {
                MONGO_URI: URI_REAL,
                MONGO_URI_TEST: URI_TEST,
            });

            assert.equal(destino.uri, URI_TEST);
            assert.equal(destino.nombreBase, 'plantilla_test');
            assert.equal(destino.proposito, proposito);
        });

        it('rechaza si MONGO_URI_TEST no está definida', () => {
            const error = capturar(() => resolver(proposito, { MONGO_URI: URI_REAL }));
            verificarMensajeSeguro(error, /MONGO_URI_TEST no está definida/);
        });

        it('rechaza si MONGO_URI_TEST es igual a MONGO_URI', () => {
            const error = capturar(() =>
                resolver(proposito, { MONGO_URI: URI_REAL, MONGO_URI_TEST: URI_REAL })
            );
            verificarMensajeSeguro(error, /es igual a MONGO_URI/);
        });

        it('rechaza si el nombre de la base no termina en _test', () => {
            const error = capturar(() =>
                resolver(proposito, {
                    MONGO_URI: URI_REAL,
                    MONGO_URI_TEST: 'mongodb://127.0.0.1:27017/plantilla',
                })
            );
            verificarMensajeSeguro(error, /no termina en _test/);
            assert.match(error.message, /plantilla/, 'debe nombrar la base, nunca la URI');
        });

        it('rechaza con NODE_ENV=production', () => {
            const error = capturar(() =>
                resolver(proposito, {
                    NODE_ENV: 'production',
                    MONGO_URI: URI_REAL,
                    MONGO_URI_TEST: URI_TEST,
                })
            );
            verificarMensajeSeguro(error, /NODE_ENV=production/);
        });

        it('no filtra la URI ni credenciales en ninguno de sus rechazos', () => {
            const entornos = [
                {},
                { MONGO_URI: URI_REAL, MONGO_URI_TEST: URI_REAL },
                { MONGO_URI_TEST: URI_REAL },
                { NODE_ENV: 'production', MONGO_URI_TEST: URI_TEST },
            ];

            for (const entorno of entornos) {
                const error = capturar(() => resolver(proposito, entorno));
                assert.doesNotMatch(error.message, FUGA);
            }
        });
    });
}

describe('resolverDestino: propósito "seed"', () => {
    it('rechaza sin el flag --confirmar-base-real', () => {
        const error = capturar(() =>
            resolver(PROPOSITOS.SEED, { MONGO_URI: URI_REAL }, ARGV_SEED)
        );

        verificarMensajeSeguro(error, /--confirmar-base-real/);
    });

    it('explica por qué hace falta confirmar: el seed escribe en la base real', () => {
        const error = capturar(() =>
            resolver(PROPOSITOS.SEED, { MONGO_URI: URI_REAL }, ARGV_SEED)
        );

        assert.match(error.message, /base real/);
        verificarMensajeSeguro(error, /MONGO_URI/);
    });

    it('acepta con el flag y reporta la base de destino', () => {
        const destino = resolver(PROPOSITOS.SEED, { MONGO_URI: URI_REAL }, ARGV_CONFIRMADO);

        assert.equal(destino.uri, URI_REAL);
        assert.equal(destino.nombreBase, 'plantilla');
        assert.equal(destino.proposito, PROPOSITOS.SEED);
    });

    it('detecta el flag en cualquier posición de argv', () => {
        const destino = resolver(
            PROPOSITOS.SEED,
            { MONGO_URI: URI_REAL },
            ['node', '--env-file=.env', 'scripts/seed.js', '--confirmar-base-real']
        );

        assert.equal(destino.nombreBase, 'plantilla');
    });

    it('no acepta el flag dentro de otro argumento', () => {
        assert.throws(
            () =>
                resolver(PROPOSITOS.SEED, { MONGO_URI: URI_REAL }, [
                    'node',
                    'scripts/seed.js',
                    '--confirmar-base-real=no',
                ]),
            /--confirmar-base-real/
        );
    });

    it('rechaza si MONGO_URI no está definida aunque el flag esté presente', () => {
        const error = capturar(() => resolver(PROPOSITOS.SEED, {}, ARGV_CONFIRMADO));
        verificarMensajeSeguro(error, /MONGO_URI no está definida/);
    });

    it('no exige MONGO_URI_TEST: el seed apunta a la base de la aplicación', () => {
        const destino = resolver(PROPOSITOS.SEED, { MONGO_URI: URI_REAL }, ARGV_CONFIRMADO);
        assert.equal(destino.uri, URI_REAL);
    });
});

describe('resolverDestino: propósito desconocido', () => {
    it('rechaza un propósito que no está en PROPOSITOS', () => {
        const error = capturar(() => resolver('otro', { MONGO_URI: URI_REAL }));
        assert.match(error.message, /propósito/i);
        assert.match(error.message, /app, tests, seed, limpieza/);
    });
});

describe('nombreBaseDe', () => {
    it('extrae el nombre de la base del path de la URI', () => {
        assert.equal(nombreBaseDe(URI_TEST), 'plantilla_test');
        assert.equal(nombreBaseDe(URI_REAL), 'plantilla');
    });

    it('ignora la query string', () => {
        assert.equal(
            nombreBaseDe('mongodb://127.0.0.1:27017/plantilla?retryWrites=true&w=majority'),
            'plantilla'
        );
    });

    it('devuelve cadena vacía si la URI no declara base', () => {
        assert.equal(nombreBaseDe('mongodb://127.0.0.1:27017'), '');
    });

    it('devuelve cadena vacía si la URI termina en barra', () => {
        assert.equal(nombreBaseDe('mongodb://127.0.0.1:27017/'), '');
    });

    it('tolera una barra final después del nombre', () => {
        assert.equal(nombreBaseDe('mongodb://127.0.0.1:27017/plantilla_test/'), 'plantilla_test');
    });

    it('devuelve cadena vacía ante una URI inválida o ausente, sin lanzar', () => {
        assert.equal(nombreBaseDe('esto-no-es-una-uri'), '');
        assert.equal(nombreBaseDe(''), '');
        assert.equal(nombreBaseDe(undefined), '');
        assert.equal(nombreBaseDe(null), '');
    });

    it('nunca devuelve credenciales ni el host', () => {
        assert.doesNotMatch(nombreBaseDe(URI_REAL), FUGA);
    });
});

describe('verificarConexion', () => {
    it('acepta una conexión que resolvió a la base esperada', () => {
        assert.doesNotThrow(() =>
            verificarConexion({ name: 'plantilla_test' }, 'plantilla_test')
        );
    });

    it('rechaza una conexión que resolvió a otra base', () => {
        const error = capturar(() => verificarConexion({ name: 'plantilla' }, 'plantilla_test'));

        verificarMensajeSeguro(error, /plantilla_test/);
        assert.match(error.message, /plantilla/, 'debe nombrar la base real resuelta');
    });

    it('rechaza si no hay conexión', () => {
        const error = capturar(() => verificarConexion(null, 'plantilla_test'));
        assert.match(error.message, /conexión/i);
    });

    it('rechaza si la conexión no informa el nombre de la base', () => {
        const error = capturar(() => verificarConexion({}, 'plantilla_test'));
        verificarMensajeSeguro(error, /plantilla_test/);
    });

    it('rechaza si la base esperada no se pudo determinar', () => {
        const error = capturar(() => verificarConexion({ name: 'plantilla' }, ''));
        assert.match(error.message, /nombre de base/i);
    });
});
