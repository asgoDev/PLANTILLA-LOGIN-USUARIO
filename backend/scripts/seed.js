/**
 * seed.js — crea el primer administrador (S5, R-04, R-30).
 *
 * Reglas que no se negocian:
 *  - La contraseña se toma de `SEED_PASSWORD` y NUNCA se imprime ni se escribe en
 *    claro: la hashea Better Auth en la colección `account` (R-04).
 *  - Se rechazan los valores predeterminados conocidos y cualquier contraseña que no
 *    cumpla la política del dominio.
 *  - El alta pasa por `provisionUser`, el único punto de creación (S5): la cuenta nace
 *    con `emailVerified: true` y `debeCambiarPassword: true` (decisiones #31 y #33).
 *  - No se escribe `cargo`: el campo se retiró del modelo de usuarios.
 *  - El entorno NO se carga de forma implícita: no hay `dotenv` aquí. La base de datos
 *    destino la resuelve `destino-bd.js` con el propósito `seed`: `MONGO_URI` más el
 *    flag explícito `--confirmar-base-real`, porque el seed escribe en la base real.
 *    El script imprime el nombre de la base resuelta antes y después de conectar para
 *    que el operador vea el destino (nunca la URI ni credenciales).
 *
 * Ejecutar con: pnpm run seed -- --confirmar-base-real
 * (equivale a `node --env-file=.env scripts/seed.js --confirmar-base-real`)
 */

import { pathToFileURL } from 'node:url';

import mongoose from 'mongoose';

import { provisionService, userRepository } from '../src/container.js';
import {
    PROPOSITOS,
    resolverDestino,
    verificarConexion,
} from '../src/infrastructure/database/destino-bd.js';
import { erroresDePoliticaPassword } from '../src/shared/security/password.policy.js';

/**
 * Contraseñas de semilla que ya circularon en la plantilla: aceptarlas crearía el
 * admin con una credencial conocida (R-30).
 */
export const PASSWORDS_SEMILLA_CONOCIDAS = new Set([
    'admin123!',
    'contrasenasegura123!',
]);

/**
 * Valida la contraseña de la semilla y devuelve el valor intacto (nunca se transforma),
 * para que el llamador no tenga que volver a leer el entorno.
 *
 * @param {unknown} password
 * @returns {string}
 */
export const validarPasswordSeed = (password) => {
    const valor = typeof password === 'string' ? password : '';

    if (!valor.trim()) {
        throw new Error('SEED_PASSWORD es obligatoria.');
    }

    if (PASSWORDS_SEMILLA_CONOCIDAS.has(valor.trim().toLowerCase())) {
        throw new Error('SEED_PASSWORD no puede usar una contraseña predeterminada conocida.');
    }

    // Misma política que el alta y que `validatePasswordPolicy` (H-07)
    const [incumplimiento] = erroresDePoliticaPassword(valor);
    if (incumplimiento) {
        throw new Error(`SEED_PASSWORD no cumple la política de contraseñas: ${incumplimiento}`);
    }

    return valor;
};

/**
 * Datos del administrador a partir del entorno, con los valores por defecto de la
 * plantilla. `fechaNacimiento` es obligatoria en el modelo de usuarios.
 *
 * @param {object} [env]
 * @returns {object}
 */
export const datosAdminDesdeEntorno = (env = process.env) => {
    // La identidad de arranque no se inventa: un correo y una cédula por defecto
    // serían públicos, y todo deploy que siembre sin SEED_* compartiría el mismo login.
    if (!env.SEED_EMAIL || !env.SEED_CEDULA) {
        throw new Error(
            'SEED_EMAIL y SEED_CEDULA son obligatorias: no hay identidad de arranque por defecto.'
        );
    }

    return {
        nombre: env.SEED_NOMBRE || 'Admin',
        apellido: env.SEED_APELLIDO || 'Sistema',
        cedula: env.SEED_CEDULA,
        email: env.SEED_EMAIL,
        fechaNacimiento: env.SEED_FECHA_NACIMIENTO || '1990-01-01',
        role: 'admin',
        estado: 'activo',
    };
};

/**
 * Crea el administrador de arranque si todavía no existe ninguno.
 *
 * No conecta ni desconecta la base: así lo usan el CLI y las pruebas (S8).
 *
 * @param {object} opciones
 * @param {import('../src/modules/users/user.provision.service.js').default} opciones.provisionService
 * @param {{ findOne: (query: object) => Promise<object|null> }} opciones.userRepository
 * @param {string} opciones.password contraseña en claro, solo para el alta
 * @param {object} [opciones.datos]  datos de dominio del admin
 * @returns {Promise<{ creado: boolean, usuario: object }>}
 */
export const sembrarAdmin = async ({ provisionService, userRepository, password, datos = {} }) => {
    const passwordValidada = validarPasswordSeed(password);

    const existente = await userRepository.findOne({ role: 'admin' });
    if (existente) return { creado: false, usuario: existente };

    const usuario = await provisionService.provisionUser({
        datos: {
            ...datosAdminDesdeEntorno({}),
            ...datos,
            password: passwordValidada,
        },
        modoAlta: 'password',
        actorId: null,
    });

    return { creado: true, usuario };
};

/** ¿Se ejecutó este módulo directamente (`npm run seed`) y no como import? */
const esEjecucionDirecta = () => {
    const entrada = process.argv[1];
    if (!entrada) return false;
    return pathToFileURL(entrada).href === import.meta.url;
};

/**
 * Entrada del CLI. Nunca imprime la contraseña ni la URI: solo datos del admin.
 */
const main = async () => {
    try {
        const password = validarPasswordSeed(process.env.SEED_PASSWORD);

        // Ruteo único (S8): MONGO_URI + flag `--confirmar-base-real`.
        const destino = resolverDestino({ proposito: PROPOSITOS.SEED });
        console.log(`🌱 Seed sobre la base de datos: "${destino.nombreBase || 'sin nombre'}"`);

        await mongoose.connect(destino.uri);
        // El destino se confirma siempre: nunca la URI ni las credenciales, solo el
        // nombre de la base resuelta por la conexión.
        verificarConexion(mongoose.connection, destino.nombreBase);
        console.log(`✅ Conectado a MongoDB — base de datos: "${mongoose.connection.name}"`);

        const { creado, usuario } = await sembrarAdmin({
            provisionService,
            userRepository,
            password,
            datos: datosAdminDesdeEntorno(process.env),
        });

        if (!creado) {
            console.log('ℹ️  Ya existe un usuario admin:', usuario.email);
            console.log('   No se creó un nuevo usuario.');
        } else {
            console.log('🎉 Usuario admin creado exitosamente:');
            console.log(`   Nombre:  ${usuario.nombre} ${usuario.apellido}`);
            console.log(`   Cédula:  ${usuario.cedula}`);
            console.log(`   Email:   ${usuario.email}`);
            console.log(`   Role:    ${usuario.role}`);
            console.log('\nEl administrador deberá cambiar la contraseña en su primer inicio de sesión.');
        }

        await mongoose.disconnect();
        process.exit(0);
    } catch (error) {
        console.error('❌ Error en el seed:', error.message);
        process.exit(1);
    }
};

if (esEjecucionDirecta()) main();
