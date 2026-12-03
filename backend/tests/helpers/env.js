/**
 * env.js — banderas de entorno fijadas antes de cargar la app (S5, S9).
 *
 * `container.js` resuelve `AUTH_EMAIL_ENABLED` al evaluarse, así que el valor debe
 * existir antes de que se importe `src/server.js`. Este módulo se importa primero
 * (el orden de las sentencias `import` define el orden de evaluación) y fija el
 * flag apagado: la costura de correo no tiene proveedor en esta migración
 * (decisión #32) y la suite debe ser determinista aunque el `.env` local traiga
 * otro valor. `dotenv` nunca sobrescribe una variable ya definida.
 */

process.env.AUTH_EMAIL_ENABLED = 'false';

export const AUTH_EMAIL_ENABLED_EN_PRUEBAS = false;
