import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { createHash } from 'node:crypto';
import { getRedisClient } from '../../infrastructure/redis/redis.client.js';
import AppError from '../errors/AppError.js';

/**
 * Crea el store para el rate limiter.
 * Usa Redis si está disponible; fallback a memoria si no.
 */
const createStore = (prefix) => {
    const client = getRedisClient();
    if (client) {
        return new RedisStore({
            sendCommand: (...args) => client.call(...args),
            prefix: `rl:${prefix}:`,
        });
    }
    return undefined; // express-rate-limit usa memoria por defecto
};

/**
 * Limitador general para todas las peticiones de la API.
 * Evita abuso general y escaneo de vulnerabilidades.
 */
export const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 200, // Límite de 200 peticiones por IP
    handler: (_req, _res, next) => {
        next(new AppError(
            'Demasiadas peticiones desde esta IP. Por favor intente de nuevo más tarde.',
            429,
            'RATE_LIMITED'
        ));
    },
    standardHeaders: true, // Devuelve información del límite en las cabeceras `RateLimit-*`
    legacyHeaders: false, // Deshabilita las cabeceras `X-RateLimit-*` antiguas
    store: createStore('api'),
});

/**
 * Limitador estricto por IP para rutas de autenticación (Login).
 * Protege contra ataques de fuerza bruta.
 */
const authPorIp = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 10, // Límite de 10 intentos de inicio de sesión por IP
    handler: (_req, _res, next) => {
        next(new AppError(
            'Demasiados intentos de inicio de sesión. Por favor intente de nuevo en 15 minutos.',
            429,
            'RATE_LIMITED'
        ));
    },
    standardHeaders: true,
    legacyHeaders: false,
    store: createStore('auth'),
});

/**
 * Límite por identificador intentado (R-33, T6).
 *
 * El límite por IP no basta: `X-Forwarded-For` se puede rotar, así que un atacante
 * con muchas IPs seguiría probando contraseñas contra la misma cuenta. Este
 * limitador cuenta por CUENTA intentada, de modo que rotar la cabecera ya no
 * multiplica los intentos. Se suma al límite por IP; no lo reemplaza.
 */

/** Prefijo de las claves del limitador por identificador. */
const PREFIJO_IDENTIFICADOR = 'id:';

/** Clave de un intento sin identificador utilizable (nunca se deja vacía). */
export const CLAVE_IDENTIFICADOR_AUSENTE = `${PREFIJO_IDENTIFICADOR}anonimo`;

/**
 * Corte de la entrada antes de calcular el hash. Acota el trabajo y el tamaño de
 * la clave; dos identificadores que solo difieran más allá del corte comparten
 * contador (irrelevante: ningún identificador real se acerca a esa longitud).
 */
const LONGITUD_MAXIMA_IDENTIFICADOR = 256;

/** Longitud del hash hexadecimal que forma el cuerpo de la clave. */
const LONGITUD_HASH = 32;

/**
 * Clave del límite por identificador: `id:<sha256 truncado>`.
 *
 * Normaliza con `trim` y minúsculas (el email de login no distingue mayúsculas y
 * los espacios de los extremos no identifican a nadie) y guarda solo el hash: en
 * la memoria del limitador o en Redis nunca queda el email o la cédula intentados.
 *
 * @param {unknown} identificador valor crudo de `req.body.identifier`
 * @returns {string} clave acotada y estable
 */
export const claveDeIdentificador = (identificador) => {
    if (typeof identificador !== 'string') return CLAVE_IDENTIFICADOR_AUSENTE;

    const normalizado = identificador.trim().toLowerCase().slice(0, LONGITUD_MAXIMA_IDENTIFICADOR);
    if (!normalizado) return CLAVE_IDENTIFICADOR_AUSENTE;

    const hash = createHash('sha256').update(normalizado, 'utf8').digest('hex').slice(0, LONGITUD_HASH);
    return `${PREFIJO_IDENTIFICADOR}${hash}`;
};

/** Un identificador ausente o basura no tiene cuenta que atacar: solo cuenta la IP. */
const sinIdentificador = (req) => claveDeIdentificador(req.body?.identifier) === CLAVE_IDENTIFICADOR_AUSENTE;

/**
 * Limitador por identificador intentado: mismo identificador, mismo contador.
 *
 * `skip` deja fuera del contador los cuerpos sin identificador: con una clave de
 * fallback compartida, diez peticiones malformadas bloquearían el login de todos.
 */
export const loginIdentifierLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 10, // 10 intentos por cuenta; el límite por IP sigue aplicando aparte
    skip: sinIdentificador,
    // Un login exitoso no consume el presupuesto: el contador mide ataques, no uso.
    // Sin esto, once inicios de sesión legítimos en 15 minutos bloqueaban la cuenta.
    skipSuccessfulRequests: true,
    keyGenerator: (req) => claveDeIdentificador(req.body?.identifier),
    handler: (_req, _res, next) => {
        next(new AppError(
            'Demasiados intentos de inicio de sesión para esta cuenta. Por favor intente de nuevo en 15 minutos.',
            429,
            'RATE_LIMITED'
        ));
    },
    standardHeaders: true,
    legacyHeaders: false,
    store: createStore('auth-identificador'),
});

/**
 * Limitador de rutas de autenticación: IP + identificador intentado.
 *
 * Se exporta compuesto para que el montaje no cambie: las rutas siguen aplicando
 * un solo middleware. El límite por identificador solo cuenta cuando el cuerpo
 * trae `identifier`, que es la forma del login.
 */
export const authLimiter = [authPorIp, loginIdentifierLimiter];

/**
 * Limitador estricto para el cambio de contraseña.
 * Permite máximo 5 intentos cada 15 minutos por IP.
 * Previene ataques de fuerza bruta sobre la contraseña actual del usuario.
 */
export const passwordChangeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 5,
    handler: (_req, _res, next) => {
        next(new AppError(
            'Demasiados intentos de cambio de contraseña. Por favor intente de nuevo en 15 minutos.',
            429,
            'RATE_LIMITED'
        ));
    },
    standardHeaders: true,
    legacyHeaders: false,
    store: createStore('pwd-change'),
});

