/**
 * auth.js — utilidades compartidas por la suite de autenticación y de usuarios.
 *
 * Reglas:
 *  - Las **fixtures** de prueba se crean con `auth.api.createUser` para poder fijar
 *    `role`, `estado` y `debeCambiarPassword`, que el alta de producto fuerza
 *    (`provisionUser`, S5). El camino de producto se prueba por HTTP.
 *  - Nunca se imprime el valor de una cookie ni de un token: solo sus atributos.
 */

import request from 'supertest';

import { getAuth, SESSION_EXPIRES_IN } from '../../src/modules/auth/better-auth.js';
import app from '../../src/server.js';

/** Contraseña de prueba que cumple la política del dominio. */
export const PASSWORD_VALIDA = 'Password123';

/** Fecha de nacimiento fija para que las pruebas sean deterministas. */
const FECHA_NACIMIENTO = new Date('1990-01-02T00:00:00.000Z');

/**
 * Crea un usuario administrado por Better Auth.
 *
 * @param {object} datos
 * @param {string} datos.email
 * @param {string} [datos.cedula]
 * @param {string} [datos.password]
 * @returns {Promise<object>} usuario creado (incluye `id` String de 32 caracteres)
 */
export const crearUsuario = async ({
    email,
    cedula = null,
    password = PASSWORD_VALIDA,
    nombre = 'Ana',
    apellido = 'Perez',
    role = 'usuario',
    estado = 'activo',
    debeCambiarPassword = false,
}) => {
    const auth = getAuth();
    const { user } = await auth.api.createUser({
        body: {
            email,
            password,
            name: `${nombre} ${apellido}`,
            data: {
                nombre,
                apellido,
                cedula,
                fechaNacimiento: FECHA_NACIMIENTO,
                role,
                estado,
                debeCambiarPassword,
            },
        },
    });

    return user;
};

/** `Set-Cookie` de una respuesta de supertest, siempre como arreglo. */
export const setCookiesDe = (respuesta) => {
    const crudo = respuesta.headers['set-cookie'];
    if (!crudo) return [];
    return Array.isArray(crudo) ? crudo : [crudo];
};

/** Atributos de una línea `Set-Cookie` en un mapa con claves en minúsculas. */
export const atributosDeCookie = (linea) => {
    const mapa = new Map();
    for (const parte of String(linea).split(';')) {
        const [clave, ...resto] = parte.trim().split('=');
        mapa.set(clave.toLowerCase(), resto.length ? resto.join('=') : true);
    }
    return mapa;
};

/** Nombre de la cookie de Better Auth (cambia de prefijo según el entorno). */
export const esCookieDeSesion = (linea) => String(linea).split(';')[0].includes('session_token');

/** Línea `Set-Cookie` de la sesión. */
export const cookieDeSesion = (lineas) => lineas.find(esCookieDeSesion) ?? null;

/** Cabecera `Cookie` para reenviar la sesión en la siguiente petición. */
export const cabeceraCookie = (lineas) => lineas.map((linea) => linea.split(';')[0].trim()).join('; ');

/** Duración esperada de la sesión, en segundos. */
export const MAX_AGE_ESPERADO = String(SESSION_EXPIRES_IN);

/**
 * Inicia sesión por HTTP y devuelve la respuesta y la cabecera `Cookie` reenviable.
 *
 * @param {string} identifier email o cédula
 * @param {string} [password]
 * @returns {Promise<{ respuesta: import('supertest').Response, cookie: string }>}
 */
export const iniciarSesion = async (identifier, password = PASSWORD_VALIDA) => {
    const respuesta = await request(app).post('/api/auth/login').send({ identifier, password });
    return { respuesta, cookie: cabeceraCookie(setCookiesDe(respuesta)) };
};

/**
 * Crea una sesión SIN pasar por HTTP (no consume `authLimiter`).
 *
 * Uso exclusivo: fixtures de prueba que necesitan una cookie válida pero cuyo
 * objeto no es el login. `authLimiter` permite 10 inicios de sesión por IP y
 * archivo, así que los fixtures no deben gastar ese presupuesto.
 *
 * @param {string} identifier email del usuario, ya creado
 * @param {string} [password]
 * @returns {Promise<{ cookie: string, usuario: object }>}
 */
export const sesionDirecta = async (identifier, password = PASSWORD_VALIDA) => {
    const respuesta = await getAuth().api.signInEmail({
        body: { email: identifier, password },
        asResponse: true,
    });

    if (!respuesta.ok) {
        throw new Error(`No se pudo crear la sesión de prueba: ${respuesta.status}`);
    }

    const cuerpo = await respuesta.json();
    const cookies = typeof respuesta.headers?.getSetCookie === 'function'
        ? respuesta.headers.getSetCookie()
        : [respuesta.headers.get('set-cookie')].filter(Boolean);

    return { cookie: cabeceraCookie(cookies), usuario: cuerpo?.user ?? null };
};

/**
 * Crea un administrador de prueba y devuelve su cookie de sesión.
 *
 * La sesión se crea sin HTTP (`sesionDirecta`), así que NO consume `authLimiter`:
 * el login del administrador no es el objeto de estas pruebas y el presupuesto de
 * 10 inicios de sesión por archivo queda para lo que sí se prueba.
 */
export const entrarComoAdmin = async ({ email, cedula }) => {
    await crearUsuario({ email, cedula, role: 'admin' });
    const { cookie } = await sesionDirecta(email);
    return cookie;
};

/** Atributos de cookie exigidos por S1. */
export const atributosEsperados = (linea) => {
    const atributos = atributosDeCookie(linea);
    return {
        httpOnly: atributos.has('httponly'),
        secure: atributos.has('secure'),
        sameSite: atributos.get('samesite') ?? null,
        maxAge: atributos.get('max-age') ?? null,
        path: atributos.get('path') ?? null,
    };
};
