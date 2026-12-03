/**
 * password.policy.js — política de contraseñas compartida (S5, H-07, R-27).
 *
 * Una sola fuente de verdad para las tres capas que tocan contraseñas:
 *  - `user.validation.js` / `profile.validation.js` (Zod) para el 400 del envelope;
 *  - `auth.service.js` antes de llamar a `setUserPassword` / `changePassword`, porque
 *    la librería acepta `aaaaaaaa` (H-07: R-27 confirmado);
 *  - `provisionUser` en el alta.
 *
 * También genera la contraseña temporal del reset administrativo. El valor devuelto
 * es la única copia que existe: no se guarda, no se registra y no se audita.
 */

import { randomBytes } from 'node:crypto';

import AppError from '../errors/AppError.js';

/** Longitud mínima de la política del dominio (§2.3 #25). */
export const LONGITUD_MINIMA_PASSWORD = 8;

/** Mensajes exactos de la política (los mismos en Zod y en el servicio). */
export const MENSAJES_POLITICA_PASSWORD = {
    longitud: `La contraseña debe tener al menos ${LONGITUD_MINIMA_PASSWORD} caracteres`,
    minuscula: 'La contraseña debe contener al menos una letra minúscula',
    mayuscula: 'La contraseña debe contener al menos una letra mayúscula',
    numero: 'La contraseña debe contener al menos un número',
};

/**
 * Devuelve la lista de incumplimientos de la política (vacía si cumple).
 *
 * @param {unknown} password
 * @returns {string[]}
 */
export const erroresDePoliticaPassword = (password) => {
    const valor = typeof password === 'string' ? password : '';
    const errores = [];

    if (valor.length < LONGITUD_MINIMA_PASSWORD) errores.push(MENSAJES_POLITICA_PASSWORD.longitud);
    if (!/[a-z]/.test(valor)) errores.push(MENSAJES_POLITICA_PASSWORD.minuscula);
    if (!/[A-Z]/.test(valor)) errores.push(MENSAJES_POLITICA_PASSWORD.mayuscula);
    if (!/[0-9]/.test(valor)) errores.push(MENSAJES_POLITICA_PASSWORD.numero);

    return errores;
};

/**
 * Valida la política y lanza `400 INVALID_PASSWORD_POLICY` si no se cumple.
 * Debe invocarse antes de CUALQUIER `setUserPassword` / `changePassword` (H-07).
 *
 * @param {unknown} password
 * @returns {true}
 */
export const validatePasswordPolicy = (password) => {
    const [primerError] = erroresDePoliticaPassword(password);
    if (primerError) throw new AppError(primerError, 400, 'INVALID_PASSWORD_POLICY');
    return true;
};

/** Alfabeto sin caracteres ambiguos (sin O/0, I/l/1) para dictar por teléfono. */
const ALFABETO_TEMPORAL = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/**
 * Genera una contraseña temporal fuerte que cumple la política del dominio.
 *
 * El prefijo `Aa1` garantiza mayúscula, minúscula y número; el resto es aleatorio
 * criptográfico. El valor solo existe en la respuesta del reset (S5).
 *
 * @returns {string}
 */
export const generarPasswordTemporal = () => {
    const bytes = randomBytes(16);
    let aleatorio = '';
    for (const byte of bytes) aleatorio += ALFABETO_TEMPORAL[byte % ALFABETO_TEMPORAL.length];
    return `Aa1${aleatorio}`;
};
