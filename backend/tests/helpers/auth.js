/**
 * auth.js — utilidades compartidas por la suite de autenticación.
 *
 * Reglas:
 *  - Los usuarios se crean con `auth.api.createUser` (alta administrativa), que es
 *    el único punto de creación disponible mientras `provisionUser` sea de T2.
 *  - Nunca se imprime el valor de una cookie ni de un token: solo sus atributos.
 */

import { getAuth, SESSION_EXPIRES_IN } from '../../src/modules/auth/better-auth.js';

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
