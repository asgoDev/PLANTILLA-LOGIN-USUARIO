/**
 * ip.js — única fuente de la IP del cliente (R-33, T6).
 *
 * Problema que resuelve: detrás de dos proxies (Vercel reescribe a Render) el
 * extremo izquierdo de `X-Forwarded-For` lo aporta el cliente. Leerlo convierte la
 * IP de auditoría en un dato que el atacante elige y permite esquivar el rate
 * limit rotando esa cabecera.
 *
 * Regla: la IP sale SIEMPRE de `req.ip`, que Express calcula saltando tantos
 * proxies como declare `trust proxy` (`TRUST_PROXY` en `server.js`). Este módulo
 * no interpreta cabeceras de reenvío por su cuenta: si `trust proxy` está mal
 * calibrado, la IP será incorrecta, no falsificable por el cliente a voluntad.
 *
 * `CABECERA_IP_CLIENTE` es la cabecera propia que se publica hacia Better Auth
 * (`advanced.ipAddress.ipAddressHeaders`): se sobrescribe en cada petición, así
 * que un valor enviado por el cliente nunca sobrevive hasta `auth.api`.
 */

/** Cabecera propia con la IP de confianza; la confianza la define `trust proxy`. */
export const CABECERA_IP_CLIENTE = 'x-cliente-ip';

/**
 * Prefijo con el que Node entrega una IPv4 cuando el socket es IPv6
 * (`::ffff:203.0.113.7`).
 */
const PREFIJO_IPV4_MAPEADA = /^::ffff:/i;

/**
 * Forma aceptable de una IP ya calculada: solo dígitos hexadecimales, puntos y
 * dos puntos, con la longitud máxima de una IPv6 (45). Cualquier otra cosa es
 * basura derivada de un `trust proxy` mal calibrado y no se propaga: publicarla
 * en una cabecera permitiría inyectar valores arbitrarios en `auth.api`.
 */
const FORMA_DE_IP = /^[0-9a-f:.]{2,45}$/i;

/**
 * IP del cliente ya calculada por Express, normalizada.
 *
 * @param {{ ip?: string }} [req] petición de Express
 * @returns {string|null} IP sin el prefijo `::ffff:`, o `null` si no hay valor utilizable
 */
export const ipDelCliente = (req) => {
    const crudo = req?.ip;
    if (typeof crudo !== 'string') return null;

    const valor = crudo.trim().replace(PREFIJO_IPV4_MAPEADA, '');
    return FORMA_DE_IP.test(valor) ? valor : null;
};

/**
 * Middleware que sobrescribe `x-cliente-ip` con la IP de confianza.
 *
 * Sobrescribe, no agrega: si el cliente envió `x-cliente-ip` con otro valor, se
 * reemplaza. Si no hay IP utilizable, la cabecera se elimina para que Better Auth
 * no guarde un valor del cliente en `session.ipAddress`.
 *
 * @type {import('express').RequestHandler}
 */
export const middlewareIpCliente = (req, _res, next) => {
    const ip = ipDelCliente(req);

    if (ip) req.headers[CABECERA_IP_CLIENTE] = ip;
    else delete req.headers[CABECERA_IP_CLIENTE];

    next();
};

/** Salto por defecto: un proxy inmediato (`trust proxy`). */
const SALTOS_POR_DEFECTO = 1;

/** Valores que apagan la confianza en proxies. */
const VALORES_SIN_CONFIANZA = new Set(['false', '0']);

/**
 * Traduce `TRUST_PROXY` al valor de `app.set('trust proxy', …)`.
 *
 * - ausente o vacío → `1` (un proxy inmediato);
 * - `false`/`0` → `false` (no se confía en ningún salto);
 * - entero positivo → ese número de saltos;
 * - `true` → `1`: confiar en toda la cadena dejaría que el cliente eligiera su
 *   propia IP con solo añadir entradas a `X-Forwarded-For`;
 * - cualquier otro valor → `1` y aviso, porque un número de saltos inventado
 *   produciría IPs silenciosamente incorrectas.
 *
 * @param {unknown} valor contenido crudo de `TRUST_PROXY`
 * @returns {number|false} saltos confiables
 */
export const resolverSaltosProxy = (valor) => {
    if (valor === undefined || valor === null) return SALTOS_POR_DEFECTO;

    const texto = String(valor).trim();
    if (texto === '') return SALTOS_POR_DEFECTO;

    const minusculas = texto.toLowerCase();
    if (minusculas === 'true') {
        console.warn('⚠️  [proxy] TRUST_PROXY=true no está permitido (confiaría en cualquier cadena). Se usa 1.');
        return SALTOS_POR_DEFECTO;
    }
    if (VALORES_SIN_CONFIANZA.has(minusculas)) return false;

    if (/^\d+$/.test(texto)) {
        const saltos = Number(texto);
        if (Number.isSafeInteger(saltos) && saltos >= 1) return saltos;
    }

    console.warn('⚠️  [proxy] TRUST_PROXY no es un entero de saltos válido. Se usa 1.');
    return SALTOS_POR_DEFECTO;
};
