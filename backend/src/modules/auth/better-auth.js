/**
 * better-auth.js — configuración única de Better Auth en el servidor.
 *
 * Decisiones fijadas por el plan y las enmiendas del spike T0
 * (`odd/tasks/migracion-better-auth.md`, S12):
 *
 * - `advanced.database.generateId` es una FUNCIÓN: el adapter de MongoDB
 *   convierte el id en `ObjectId` si no se le pasa (H-01 / R-36).
 * - `advanced.ipAddress.ipAddressHeaders = ['x-cliente-ip']`: la sesión guarda la IP
 *   calculada por Express con `trust proxy`, publicada en una cabecera propia por
 *   `middlewareIpCliente` (H-03 / R-33 / T6). No se lee ninguna cabecera de reenvío
 *   del cliente.
 * - `TRUST_PROXY` (en `server.js`) es el número de saltos confiables: dos detrás de
 *   Vercel → Render. La confianza la define ese ajuste, no este módulo.
 * - `session.expiresIn = 28800` y `updateAge = expiresIn`: 8 h fijas, sin
 *   renovación deslizante (S1).
 * - `databaseHooks.session.create.before`: sesión única; cada login revoca la
 *   anterior (R-28, S1/S4). Cuando había sesiones previas, el hook notifica al
 *   observador registrado con `configurarObservadorDeRevocaciones` para que la
 *   auditoría registre `SESSION_REVOKE` (S6). El hook NO escribe en la base de
 *   auditoría: no conoce `req` ni el servicio de auditoría, y un fallo aquí no debe
 *   romper el login (fire-and-forget).
 * - `rateLimit.enabled = false`: se conservan los limitadores de Express (S1).
 * - `disableSignUp: true`: el alta solo ocurre por `createUser` del plugin admin.
 * - El plugin `admin` se carga **solo del lado servidor**; no se monta el handler
 *   nativo de Better Auth (decision #11 del plan).
 *
 * Este módulo no expone ningún endpoint: los wrappers viven en
 * `auth.controller.js` / `auth.routes.js`.
 */

import { randomBytes } from 'node:crypto';

import mongoose from 'mongoose';
import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import { admin } from 'better-auth/plugins';
import { CABECERA_IP_CLIENTE, ipDelCliente } from '../../shared/network/ip.js';

/** Duración fija de la sesión: 8 horas, en segundos (S1). */
export const SESSION_EXPIRES_IN = 8 * 60 * 60; // 28800

/**
 * Observador de revocaciones por login nuevo (S6, R-28).
 *
 * Se inyecta desde `container.js` para no invertir la dependencia: `container.js`
 * importa `getAuth` de este módulo, así que este módulo no puede importar el
 * contenedor. El observador recibe `{ usuarioId, motivo, revocadas, ip, userAgent }`
 * y su resultado nunca afecta al login.
 */
let observadorDeRevocaciones = null;

/**
 * Registra el observador que audita las revocaciones de sesión.
 *
 * @param {(datos: { usuarioId: string, motivo: string, revocadas: number, ip: string|null, userAgent: string|null }) => Promise<void>} observador
 */
export const configurarObservadorDeRevocaciones = (observador) => {
    observadorDeRevocaciones = observador;
};

/**
 * Cuenta las sesiones abiertas de un usuario antes de revocarlas.
 *
 * `internalAdapter.deleteUserSessions` no devuelve el número de filas borradas, así
 * que la única forma de distinguir «había una sesión activa» de «primer login» es
 * contar antes. Un fallo de la cuenta se trata como 0: no se inventa una revocación.
 *
 * @param {object} contexto AuthContext
 * @param {string} usuarioId
 * @returns {Promise<number>}
 */
const contarSesionesDeUsuario = async (contexto, usuarioId) => {
    try {
        const sesiones = await contexto?.adapter?.findMany({
            model: 'session',
            where: [{ field: 'userId', value: usuarioId }],
        });
        return Array.isArray(sesiones) ? sesiones.length : 0;
    } catch {
        return 0;
    }
};

/** Notifica al observador sin poder romper la creación de la sesión. */
const notificarRevocacion = async (datos) => {
    if (!observadorDeRevocaciones) return;

    try {
        await observadorDeRevocaciones(datos);
    } catch {
        // Fire-and-forget: la auditoría nunca rompe el login (§6 S3)
    }
};

/** Longitud mínima de contraseña que aplica Better Auth (la política real es de dominio). */
const MIN_PASSWORD_LENGTH = 8;

/**
 * Campos de dominio que viven en el documento `user` que administra Better Auth.
 * `input: true` permite escribirlos desde `createUser`/`updateUser`.
 */
export const CAMPOS_DOMINIO = {
    nombre: { type: 'string', required: false, input: true },
    apellido: { type: 'string', required: false, input: true },
    cedula: { type: 'string', required: false, input: true },
    fechaNacimiento: { type: 'date', required: false, input: true },
    role: { type: 'string', required: false, input: true, defaultValue: 'usuario' },
    estado: { type: 'string', required: false, input: true, defaultValue: 'activo' },
    debeCambiarPassword: { type: 'boolean', required: false, input: true, defaultValue: false },
    telefono: { type: 'string', required: false, input: true },
    direccion: { type: 'string', required: false, input: true },
    fotoPerfil: { type: 'string', required: false, input: true },
};

/**
 * Id de 32 caracteres alfanuméricos exigido por el contrato (§3.3 y H-01).
 * Sustituye el `ObjectId` que persiste el adapter por defecto.
 */
export const generarIdString = () => randomBytes(16).toString('hex');

/** Orígenes permitidos para peticiones con credenciales (CORS + CSRF). */
const origenesConfiables = () => {
    const crudos = [process.env.FRONTEND_URL, process.env.BETTER_AUTH_URL]
        .filter(Boolean)
        .flatMap((valor) => String(valor).split(','))
        .map((valor) => valor.trim())
        .filter(Boolean);

    return [...new Set(crudos)];
};

/** `baseURL` del servicio de autenticación, sin barra final. */
const baseUrl = () => {
    const configurada = process.env.BETTER_AUTH_URL?.trim();
    if (configurada) return configurada.replace(/\/+$/, '');
    return `http://localhost:${process.env.PORT || 5000}`;
};

/**
 * Secreto de firma de las cookies de sesión. En producción es obligatorio:
 * Better Auth generaría uno efímero y las sesiones se invalidarían en cada arranque.
 */
const secreto = () => {
    const configurado = process.env.BETTER_AUTH_SECRET?.trim();
    if (configurado) return configurado;

    if (process.env.NODE_ENV === 'production') {
        throw new Error('BETTER_AUTH_SECRET no está definida: es obligatoria en producción.');
    }
    return undefined; // Better Auth genera uno efímero y avisa por consola en desarrollo
};

/**
 * Opciones de Better Auth. `database` se recibe aparte para poder construir la
 * instancia después de que Mongoose esté conectado.
 */
export const construirOpciones = (database) => ({
    baseURL: baseUrl(),
    secret: secreto(),
    trustedOrigins: origenesConfiables(),
    database,
    emailAndPassword: {
        enabled: true,
        disableSignUp: true,
        minPasswordLength: MIN_PASSWORD_LENGTH,
        requireEmailVerification: false,
    },
    session: {
        expiresIn: SESSION_EXPIRES_IN,
        // Sin renovación deslizante: la sesión dura 8 h desde el login (S1)
        updateAge: SESSION_EXPIRES_IN,
    },
    // R-28: la sesión única NO es nativa. Antes de crear una sesión se borran las que
    // el usuario tuviera abiertas, de modo que un login nuevo invalida el anterior.
    // Si había alguna, se notifica para auditar `SESSION_REVOKE` (S6): el hook no
    // escribe auditoría directamente, solo avisa al observador del contenedor.
    databaseHooks: {
        session: {
            create: {
                before: async (sesion, contexto) => {
                    const adaptador = contexto?.context?.internalAdapter;
                    if (!sesion?.userId || !adaptador?.deleteUserSessions) return;

                    const revocadas = await contarSesionesDeUsuario(contexto?.context, sesion.userId);
                    await adaptador.deleteUserSessions(sesion.userId);

                    if (revocadas > 0) {
                        await notificarRevocacion({
                            usuarioId: String(sesion.userId),
                            motivo: 'nuevo-login',
                            revocadas,
                            ip: sesion.ipAddress ?? null,
                            userAgent: sesion.userAgent ?? null,
                        });
                    }
                },
            },
        },
    },
    // Los limitadores de Express son la única capa de rate limiting (decisión #24)
    rateLimit: { enabled: false },
    advanced: {
        database: { generateId: generarIdString },
        ipAddress: { ipAddressHeaders: [CABECERA_IP_CLIENTE] },
    },
    user: { additionalFields: CAMPOS_DOMINIO },
    plugins: [admin()],
});

/** Adapter de MongoDB sobre la conexión de Mongoose ya establecida. */
const adapterMongo = () => {
    const db = mongoose.connection?.db;
    if (!db) {
        throw new Error('MongoDB no está conectado: no se puede inicializar Better Auth.');
    }
    // Sin `client` no se envuelven escrituras en transacciones (no requiere replica set).
    return mongodbAdapter(db);
};

/**
 * Crea una instancia de Better Auth. Sin argumentos usa la conexión de Mongoose.
 * @param {{ database?: any }} [opciones]
 */
export const crearAuth = ({ database } = {}) => betterAuth(construirOpciones(database ?? adapterMongo()));

let instancia = null;

/**
 * Instancia única (memoizada). Se construye en la primera llamada, siempre
 * después de `connectDB()`.
 */
export const getAuth = () => {
    if (!instancia) instancia = crearAuth();
    return instancia;
};

/* ────────────────────────────────────────────────────────────────────────── */
/*  Lectura del usuario y cabeceras (una sola fuente de verdad)               */
/* ────────────────────────────────────────────────────────────────────────── */

/**
 * Campos que la compuerta de autorización necesita del documento `user`
 * (S4: `estado`, `role`, `debeCambiarPassword` y los campos del DTO).
 */
export const CAMPOS_USUARIO_SESION = [
    'id',
    'nombre',
    'apellido',
    'email',
    'role',
    'estado',
    'debeCambiarPassword',
    'fotoPerfil',
];

/**
 * Lee un usuario del almacén que administra Better Auth.
 *
 * Se usa el adapter (y no el modelo Mongoose) para que la compuerta lea exactamente
 * el documento que escribe Better Auth: mismo `_id` String y misma colección.
 *
 * @param {object} auth                 instancia de Better Auth
 * @param {'id'|'email'|'cedula'} campo
 * @param {string} valor
 * @returns {Promise<object|null>} documento plano con `CAMPOS_USUARIO_SESION`
 */
export const buscarUsuario = async (auth, campo, valor) => {
    if (!valor) return null;
    const contexto = await auth.$context;
    const documento = await contexto.adapter.findOne({
        model: 'user',
        where: [{ field: campo, value: valor }],
        select: [...CAMPOS_USUARIO_SESION],
    });

    if (!documento) return null;

    // El adapter de MongoDB devuelve el documento crudo (`_id`), el de memoria `id`:
    // se normaliza aquí para que el resto del módulo hable siempre de `id` String.
    return { ...documento, id: String(documento.id ?? documento._id) };
};

/**
 * Cabeceras de la petición de Express en el formato que espera `auth.api`.
 *
 * R-33: la IP que la librería puede leer es SOLO la de confianza. Se sobrescribe
 * `x-cliente-ip` con `ipDelCliente(req)` —la IP que Express calculó con
 * `trust proxy`— y, si no hay ninguna utilizable, la cabecera se elimina: así un
 * `x-cliente-ip` enviado por el cliente nunca llega a `session.ipAddress`.
 *
 * @param {import('express').Request} req
 * @returns {Headers}
 */
export const cabecerasDePeticion = (req) => {
    const cabeceras = new Headers();
    for (const [clave, valor] of Object.entries(req.headers ?? {})) {
        if (valor === undefined) continue;
        if (Array.isArray(valor)) valor.forEach((item) => cabeceras.append(clave, item));
        else cabeceras.set(clave, valor);
    }

    const ip = ipDelCliente(req);
    if (ip) cabeceras.set(CABECERA_IP_CLIENTE, ip);
    else cabeceras.delete(CABECERA_IP_CLIENTE);

    return cabeceras;
};
