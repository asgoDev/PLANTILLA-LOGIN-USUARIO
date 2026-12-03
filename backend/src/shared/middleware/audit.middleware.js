/**
 * audit.middleware.js — auditoría global de escrituras (S6).
 *
 * Responsabilidades:
 *  - elegir la acción auditada (incluidas `PASSWORD_CHANGE` y `SESSION_REVOKE`);
 *  - sustituir PII (`email`, `cedula`) y secretos (contraseñas, tokens) antes de
 *    persistir, sin borrar la clave: el campo queda visible y enmascarado;
 *  - conservar el fire-and-forget: un fallo de escritura de auditoría NUNCA rompe la
 *    operación principal (§6 S3).
 *
 * La IP auditada es la que calcula Express con `trust proxy` (`ipDelCliente`), nunca
 * una cabecera de reenvío leída aquí: `X-Forwarded-For` lo controla el cliente.
 *
 * La revocación que provoca un login nuevo no ocurre en una petición normal: la
 * ejecuta el hook `session.create.before` de `better-auth.js`, que notifica a su
 * observador (registrado en `container.js`) y ese observador escribe el registro
 * `SESSION_REVOKE`. Aquí solo se cubren las rutas HTTP.
 */

import { ipDelCliente } from '../network/ip.js';

/**
 * Mapa de método HTTP → acción de auditoría
 */
const METHOD_ACTION_MAP = {
  POST:   'CREAR',
  PUT:    'ACTUALIZAR',
  PATCH:  'ACTUALIZAR',
  DELETE: 'ELIMINAR',
};

/** Reset administrativo de contraseña: `POST /api/users/:id/reset-password` (S2, S6). */
const RUTA_RESET_ADMIN = /^\/api\/users\/[^/]+\/reset-password$/;

/**
 * Ruta normalizada del request: sin query, sin barra final y con el alias versionado
 * `/api/v1` reducido a `/api`, para que la regla no dependa del montaje.
 *
 * @param {import('express').Request} req
 * @returns {string}
 */
const normalizarRuta = (req) =>
  req.originalUrl
    .split('?')[0]
    .replace(/\/+$/, '')
    .replace(/^\/api\/v1(?=\/)/, '/api');

/**
 * Extrae el módulo a partir de la ruta del request.
 * Ejemplo: /api/users/123 → "USERS"  |  /api/auth/login → "AUTH"
 */
const extractModule = (path) => {
  const segments = path.split('/').filter(Boolean);
  const apiIndex = segments.indexOf('api');
  return apiIndex !== -1 && segments[apiIndex + 1]
    ? segments[apiIndex + 1].toUpperCase()
    : 'GENERAL';
};

/**
 * Extrae el ID del recurso afectado.
 * Prioridad: parámetro :id de la ruta > campo id/._id de la respuesta JSON.
 *
 * @param {import('express').Request} req
 * @param {any} responseBody  Cuerpo ya parseado de la respuesta
 */
const extractResourceId = (req, responseBody) => {
  if (req.params?.id) return req.params.id;
  if (typeof responseBody === 'object' && responseBody !== null) {
    return (
      responseBody._id     ||
      responseBody.id      ||
      responseBody.user?.id ||
      responseBody.user?._id ||
      null
    );
  }
  return null;
};

/**
 * Nombre de campo cuyo valor nunca se audita (contraseñas y material de sesión).
 * `currentPassword` estaba ausente y se filtraba al auditar `PUT /profile/password`.
 */
const CLAVES_SENSIBLES = /^(password|currentPassword|confirmPassword|newPassword|oldPassword|passwordTemporal|accessToken|refreshToken|token|secret|pin|creditCard|cvv|ssn)$/i;

/**
 * Datos personales que se enmascaran en el body auditado (S6): se mantiene la clave
 * —para que el registro sea legible— y se sustituye el valor.
 *
 * `identifier` es la credencial de `POST /auth/login` (§S2) y puede ser el email o la
 * cédula del usuario: sin esta clave, el email del intento de login se guardaría en
 * claro en cada fila de auditoría. `correo` e `identificador` son los alias en español
 * del mismo dato, para que un cambio de nombre del campo no reabra la fuga.
 */
const CLAVES_PII = /^(email|cedula|correo|identificador|identifier)$/i;

/**
 * Valor que sustituye secretos y PII. Es un enmascarado total, no parcial: el dominio
 * del correo y el número de cédula tampoco son necesarios para auditar y cualquier
 * fragmento reduce la protección sin aportar trazabilidad.
 */
const VALOR_PROTEGIDO = '[PROTEGIDO]';

/**
 * Sustituye secretos y PII en cualquier nivel de anidación (claves sin distinguir
 * mayúsculas/minúsculas) antes de guardar en auditoría.
 */
const sanitizeBody = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeBody);

  const sanitized = {};
  for (const [key, value] of Object.entries(obj)) {
    if (CLAVES_SENSIBLES.test(key) || CLAVES_PII.test(key)) {
      sanitized[key] = VALOR_PROTEGIDO;
    } else if (typeof value === 'object' && value !== null) {
      sanitized[key] = sanitizeBody(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
};

/**
 * Acción y contexto de una petición (S6).
 *
 * @param {import('express').Request} req
 * @returns {{ accion: string, origin?: 'self'|'admin-reset' }}
 */
const resolverAccion = (req) => {
  const ruta = normalizarRuta(req);

  // Cambio de contraseña del propio usuario autenticado
  if (req.method === 'PUT' && ruta === '/api/profile/password') {
    return { accion: 'PASSWORD_CHANGE', origin: 'self' };
  }

  // Reset administrativo (temporal o enlace): lo ejecuta un admin sobre otro usuario
  if (req.method === 'POST' && RUTA_RESET_ADMIN.test(ruta)) {
    return { accion: 'PASSWORD_CHANGE', origin: 'admin-reset' };
  }

  // Revocación global de sesiones por el endpoint administrativo
  if (req.method === 'POST' && ruta.endsWith('/revoke-sessions')) {
    return { accion: 'SESSION_REVOKE' };
  }

  if (ruta.startsWith('/api/auth')) {
    if (req.method === 'POST' && ruta.endsWith('/login'))  return { accion: 'LOGIN' };
    if (req.method === 'POST' && ruta.endsWith('/logout')) return { accion: 'LOGOUT' };
  }

  return { accion: METHOD_ACTION_MAP[req.method] };
};

/**
 * Escribe el registro sin poder romper la operación principal (§6 S3).
 *
 * `AuditoriaService.create` ya absorbe sus errores, pero aquí se cubren además un
 * servicio que lance de forma sincrónica o que devuelva una promesa rechazada.
 *
 * @param {{ create: (doc: object) => any }} auditoriaService
 * @param {object} documento
 */
const registrarSinRomper = (auditoriaService, documento) => {
  try {
    const resultado = auditoriaService.create(documento);
    if (resultado && typeof resultado.catch === 'function') {
      resultado.catch(() => {});
    }
  } catch {
    // La auditoría nunca rompe la operación principal
  }
};

/**
 * Middleware global de auditoría.
 *
 * Usa el evento 'finish' de res en lugar de interceptar res.json,
 * así captura TODAS las respuestas: las del controlador (2xx) y las
 * del errorHandler (4xx / 5xx) por igual.
 *
 * El cuerpo de la respuesta se recupera desde res.__auditBody, que
 * el parche de res.json almacena sin romper el flujo normal.
 */
/** Patrones de PII que pueden viajar dentro de un texto libre (mensaje de error). */
const PATRON_CORREO = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PATRON_CEDULA = /\b[VE]-\d{6,9}\b/gi;

/**
 * Enmascara PII dentro de un texto libre.
 *
 * `sanitizeBody` trabaja por **nombre de clave**, así que no cubre un mensaje de
 * error que arrastra un correo o una cédula en su valor. Este helper cierra ese
 * canal: `detalles.error.message` se guarda enmascarado.
 *
 * @param {unknown} texto
 * @returns {unknown} el mismo valor si no es texto; el texto enmascarado si lo es
 */
export const mascararTexto = (texto) => {
  if (typeof texto !== 'string') return texto;
  return texto.replace(PATRON_CORREO, '[PROTEGIDO]').replace(PATRON_CEDULA, '[PROTEGIDO]');
};

const createAuditMiddleware = (auditoriaService) => {
  return (req, res, next) => {
    const action = METHOD_ACTION_MAP[req.method];

    // Solo auditar métodos de escritura
    if (!action) return next();

    // ── Parche mínimo: capturar el body de respuesta sin interferir ──────────
    // No devolvemos desde aquí; solo guardamos el valor para usarlo en 'finish'.
    const originalJson = res.json.bind(res);
    res.json = function (body) {
      res.__auditBody = body;
      return originalJson(body);
    };

    // ── Lógica de auditoría al finalizar la respuesta ────────────────────────
    res.on('finish', () => {
      const userId      = req.user?.id || req.auditUserId || null;
      const isAuthRoute = normalizarRuta(req).startsWith('/api/auth');

      // Detectar fallos de seguridad (intentos no autorizados)
      const isSecurityFailure = res.statusCode === 401 || res.statusCode === 403;

      // Registrar si: hay usuario, es ruta auth, o es un fallo de seguridad
      if (!userId && !isAuthRoute && !isSecurityFailure) return;

      // ── Acción: un fallo de seguridad sin usuario autenticado manda ─────────
      // (comportamiento previo conservado: un login fallido sin usuario resuelto
      // se audita como ACCESO_DENEGADO en lugar de LOGIN).
      const { accion: finalAction, origin } =
        isSecurityFailure && !userId ? { accion: 'ACCESO_DENEGADO' } : resolverAccion(req);

      const body      = res.__auditBody;
      const isSuccess = res.statusCode >= 200 && res.statusCode < 300;

      const detalles = { body: sanitizeBody(req.body) };
      if (origin) detalles.origin = origin;
      // En respuestas de error el errorHandler envía { success, message, code? }
      // Lo capturamos para poder filtrar por tipo de error en el dashboard
      if (!isSuccess && typeof body === 'object' && body !== null) {
        detalles.error = { message: mascararTexto(body?.message), code: body?.code };
      }

      registrarSinRomper(auditoriaService, {
        usuario_id: userId,
        accion:     finalAction,
        modulo:     extractModule(req.originalUrl),
        resultado:  isSuccess ? 'EXITOSO' : 'FALLIDO',
        statusCode: res.statusCode,
        recurso_id: extractResourceId(req, body) ?? null,
        url:        req.originalUrl,
        metodo:     req.method,
        // Solo la IP de confianza: `req.socket.remoteAddress` es el proxy, no el cliente
        ip:         ipDelCliente(req),
        userAgent:  req.headers['user-agent'] || null,
        detalles,
      });
    });

    next();
  };
};

export default createAuditMiddleware;
