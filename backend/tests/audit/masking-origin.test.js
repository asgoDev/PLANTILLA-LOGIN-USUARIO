/**
 * masking-origin.test.js — S6: PII enmascarada, acciones nuevas y fire-and-forget.
 *
 * Prueba de humo SIN base de datos: monta el middleware real de auditoría sobre una
 * app mínima de Express con un servicio de auditoría sustituido (stub). Así el
 * contrato observable del middleware —acción, `detalles.origin`, enmascarado y
 * resistencia a fallos— se puede comprobar sin Atlas, y la suite completa conserva
 * la garantía de que el fallo de auditoría nunca rompe la operación principal.
 *
 * Ningún valor sensible se imprime: solo se afirman igualdades o su ausencia.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';

import createAuditMiddleware from '../../src/shared/middleware/audit.middleware.js';
import AuditoriaService from '../../src/modules/auditoria/auditoria.service.js';

/** Id con la forma que emite Better Auth (32 alfanuméricos). */
const ID_USUARIO = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

/** Valor con el que el middleware sustituye la PII y los secretos. */
const ENMASCARADO = '[PROTEGIDO]';

/** Contraseñas de prueba: nunca deben aparecer en el documento auditado. */
const PASSWORD_ACTUAL = 'ActualSegura123';
const PASSWORD_NUEVA = 'NuevaSegura456';

/** Correo y cédula de prueba: deben quedar enmascarados. */
const EMAIL_PRUEBA = 'ana.perez@example.test';
const CEDULA_PRUEBA = 'V-12345678';

/**
 * App mínima con el middleware real y un servicio de auditoría sustituido.
 *
 * @param {object} servicio       objeto con `create(doc)`; sustituye a AuditoriaService
 * @param {{ usuario?: boolean }} [opciones] si `usuario` es false no hay `req.user`
 */
const construirApp = (servicio, { usuario = true } = {}) => {
    const app = express();
    app.use(express.json());

    // Simula la compuerta de autenticación: deja el usuario ya resuelto en `req.user`.
    app.use((req, _res, next) => {
        if (usuario) req.user = { id: ID_USUARIO, role: 'admin' };
        next();
    });

    app.use(createAuditMiddleware(servicio));

    const ok = (_req, res) => res.json({ success: true, data: null });

    app.put('/api/profile/password', ok);
    app.put('/api/v1/profile/password', ok);
    app.post('/api/users/:id/reset-password', ok);
    app.post('/api/users/:id/revoke-sessions', ok);
    app.post('/api/users', ok);
    app.post('/api/auth/login', ok);
    app.post('/api/auth/logout', ok);
    app.post('/api/auth/forgot-password', ok);
    app.put('/api/users/:id', ok);

    app.use((_req, res) => res.status(404).json({ success: false, message: 'no encontrada' }));

    return app;
};

/** Servicio de auditoría que solo acumula los documentos recibidos. */
const servicioEspia = () => {
    const documentos = [];
    return {
        documentos,
        servicio: {
            create: (documento) => {
                documentos.push(documento);
            },
        },
    };
};

/** Espera un turno del bucle de eventos: el registro ocurre en el evento `finish`. */
const esperarRegistro = () => new Promise((resolve) => setImmediate(resolve));

/** Primer documento auditado que cumpla el predicado. */
const buscar = (documentos, predicado) => documentos.find(predicado) ?? null;

describe('acciones de auditoría de contraseña y sesión (S6)', () => {
    it('mapea PUT /profile/password a PASSWORD_CHANGE con origin self', async () => {
        const { documentos, servicio } = servicioEspia();
        const app = construirApp(servicio);

        const respuesta = await request(app)
            .put('/api/profile/password')
            .send({ currentPassword: PASSWORD_ACTUAL, newPassword: PASSWORD_NUEVA });
        await esperarRegistro();

        assert.equal(respuesta.status, 200);
        const log = buscar(documentos, (d) => d.accion === 'PASSWORD_CHANGE');
        assert.ok(log, 'debe registrar PASSWORD_CHANGE');
        assert.equal(log.detalles.origin, 'self');
        assert.equal(log.modulo, 'PROFILE');
        assert.equal(log.usuario_id, ID_USUARIO);
    });

    it('mapea el reset administrativo a PASSWORD_CHANGE con origin admin-reset', async () => {
        const { documentos, servicio } = servicioEspia();
        const app = construirApp(servicio);

        const respuesta = await request(app)
            .post(`/api/users/${ID_USUARIO}/reset-password`)
            .send({ modo: 'temporal' });
        await esperarRegistro();

        assert.equal(respuesta.status, 200);
        const log = buscar(documentos, (d) => d.accion === 'PASSWORD_CHANGE');
        assert.ok(log, 'debe registrar PASSWORD_CHANGE');
        assert.equal(log.detalles.origin, 'admin-reset');
        assert.equal(log.modulo, 'USERS');
        assert.equal(log.recurso_id, ID_USUARIO);
        assert.equal(log.detalles.body.modo, 'temporal');
    });

    it('el reset público de /auth no se confunde con el reset administrativo', async () => {
        const { documentos, servicio } = servicioEspia();
        const app = construirApp(servicio);

        await request(app).post('/api/auth/forgot-password').send({ email: EMAIL_PRUEBA });
        await esperarRegistro();

        const log = documentos[0];
        assert.ok(log, 'debe registrar la petición');
        assert.notEqual(log.accion, 'PASSWORD_CHANGE');
        assert.equal(log.detalles.origin, undefined);
    });

    it('mantiene SESSION_REVOKE en el endpoint de revocación', async () => {
        const { documentos, servicio } = servicioEspia();
        const app = construirApp(servicio);

        const respuesta = await request(app).post(`/api/users/${ID_USUARIO}/revoke-sessions`);
        await esperarRegistro();

        assert.equal(respuesta.status, 200);
        const log = buscar(documentos, (d) => d.accion === 'SESSION_REVOKE');
        assert.ok(log, 'debe registrar SESSION_REVOKE');
        assert.equal(log.recurso_id, ID_USUARIO);
        assert.equal(log.detalles.origin, undefined, 'no es un cambio de contraseña');
    });

    it('reconoce las rutas bajo el alias /api/v1', async () => {
        const { documentos, servicio } = servicioEspia();
        const app = construirApp(servicio);

        await request(app)
            .put('/api/v1/profile/password')
            .send({ currentPassword: PASSWORD_ACTUAL, newPassword: PASSWORD_NUEVA });
        await esperarRegistro();

        const log = buscar(documentos, (d) => d.accion === 'PASSWORD_CHANGE');
        assert.ok(log, 'el alias versionado debe mapear igual');
        assert.equal(log.detalles.origin, 'self');
    });

    it('registra LOGIN y LOGOUT de las rutas de autenticación', async () => {
        const { documentos, servicio } = servicioEspia();
        const app = construirApp(servicio);

        await request(app).post('/api/auth/login').send({ identifier: EMAIL_PRUEBA, password: PASSWORD_ACTUAL });
        await request(app).post('/api/auth/logout');
        await esperarRegistro();

        assert.equal(documentos.some((d) => d.accion === 'LOGIN'), true, 'debe registrar LOGIN');
        assert.equal(documentos.some((d) => d.accion === 'LOGOUT'), true, 'debe registrar LOGOUT');
    });
});

describe('PII enmascarada en el body auditado (S6)', () => {
    it('enmascara email y cédula de forma recursiva y conserva el resto del body', async () => {
        const { documentos, servicio } = servicioEspia();
        const app = construirApp(servicio);

        await request(app)
            .post('/api/users')
            .send({
                nombre: 'Ana',
                Email: EMAIL_PRUEBA,
                CEDULA: CEDULA_PRUEBA,
                Correo: EMAIL_PRUEBA,
                Identificador: EMAIL_PRUEBA,
                direccion: { calle: 'Calle Falsa 123', email: EMAIL_PRUEBA },
                referencias: [{ email: EMAIL_PRUEBA, nota: 'vecina' }],
            });
        await esperarRegistro();

        const log = documentos[0];
        assert.ok(log, 'debe registrar el alta');
        const body = log.detalles.body;

        // Las claves siguen visibles, con el valor sustituido (no se borran)
        assert.equal(body.Email, ENMASCARADO);
        assert.equal(body.CEDULA, ENMASCARADO);
        assert.equal(body.Correo, ENMASCARADO, 'el alias en español del email también se enmascara');
        assert.equal(body.Identificador, ENMASCARADO, 'el alias del identificador también se enmascara');
        assert.equal(body.direccion.email, ENMASCARADO);
        assert.equal(body.referencias[0].email, ENMASCARADO);

        // El resto del payload sobrevive
        assert.equal(body.nombre, 'Ana');
        assert.equal(body.direccion.calle, 'Calle Falsa 123');
        assert.equal(body.referencias[0].nota, 'vecina');

        // Ningún valor original queda en el documento
        const serializado = JSON.stringify(log);
        assert.equal(serializado.includes(EMAIL_PRUEBA), false, 'el email no debe quedar en claro');
        assert.equal(serializado.toLowerCase().includes(CEDULA_PRUEBA.toLowerCase()), false, 'la cédula no debe quedar en claro');
    });

    it('nunca audita contraseñas, ni la actual ni la nueva', async () => {
        const { documentos, servicio } = servicioEspia();
        const app = construirApp(servicio);

        await request(app)
            .put('/api/profile/password')
            .send({ currentPassword: PASSWORD_ACTUAL, newPassword: PASSWORD_NUEVA });
        await esperarRegistro();

        const log = documentos[0];
        assert.ok(log, 'debe registrar el cambio');
        const body = log.detalles.body;
        assert.equal(body.currentPassword, ENMASCARADO, 'la contraseña actual tampoco se audita');
        assert.equal(body.newPassword, ENMASCARADO);

        const serializado = JSON.stringify(log);
        assert.equal(serializado.includes(PASSWORD_ACTUAL), false);
        assert.equal(serializado.includes(PASSWORD_NUEVA), false);
    });

    it('enmascara la contraseña del intento de login', async () => {
        const { documentos, servicio } = servicioEspia();
        const app = construirApp(servicio);

        await request(app)
            .post('/api/auth/login')
            .send({ identifier: EMAIL_PRUEBA, password: PASSWORD_ACTUAL });
        await esperarRegistro();

        const log = documentos[0];
        assert.equal(log.detalles.body.password, ENMASCARADO);
        assert.equal(JSON.stringify(log).includes(PASSWORD_ACTUAL), false);
    });

    it('enmascara el identificador del login: el email no sobrevive en ninguna parte de la fila', async () => {
        const { documentos, servicio } = servicioEspia();
        const app = construirApp(servicio);

        await request(app)
            .post('/api/auth/login')
            .send({ identifier: EMAIL_PRUEBA, password: PASSWORD_ACTUAL });
        await esperarRegistro();

        const log = documentos[0];
        assert.ok(log, 'debe registrar el intento de login');
        assert.equal(log.detalles.body.identifier, ENMASCARADO, 'el identificador se enmascara');
        assert.equal(log.detalles.body.password, ENMASCARADO);

        // Comprobación sobre el documento completo, no sobre un campo suelto
        const serializado = JSON.stringify(log);
        assert.equal(serializado.includes(EMAIL_PRUEBA), false, 'el email completo no puede quedar en la fila');
        assert.equal(
            serializado.toLowerCase().includes(EMAIL_PRUEBA.split('@')[0]),
            false,
            'la parte local del email tampoco',
        );
        assert.equal(
            serializado.toLowerCase().includes(EMAIL_PRUEBA.split('@')[1]),
            false,
            'el dominio del email tampoco',
        );
    });

    it('enmascara también el identificador cuando el login usa la cédula', async () => {
        const { documentos, servicio } = servicioEspia();
        const app = construirApp(servicio);

        await request(app)
            .post('/api/auth/login')
            .send({ identifier: CEDULA_PRUEBA, password: PASSWORD_ACTUAL });
        await esperarRegistro();

        const log = documentos[0];
        assert.equal(JSON.stringify(log).toLowerCase().includes(CEDULA_PRUEBA.toLowerCase()), false);
    });
});

describe('fire-and-forget de la auditoría (§6 S3)', () => {
    it('un servicio que lanza de forma sincrónica no rompe la operación principal', async () => {
        const app = construirApp({
            create: () => {
                throw new Error('auditoría caída');
            },
        });

        const respuesta = await request(app).post(`/api/users/${ID_USUARIO}/revoke-sessions`);

        assert.equal(respuesta.status, 200, 'la operación responde igual');
        assert.equal(respuesta.body.success, true);
    });

    it('un servicio que rechaza su promesa no rompe la operación principal', async () => {
        const app = construirApp({
            create: async () => {
                throw new Error('auditoría caída');
            },
        });

        const respuesta = await request(app).post(`/api/users/${ID_USUARIO}/revoke-sessions`);

        assert.equal(respuesta.status, 200, 'la operación responde igual');
        assert.equal(respuesta.body.success, true);
    });

    it('el servicio real con un repositorio roto tampoco rompe la operación principal', async () => {
        const servicioReal = new AuditoriaService({
            auditoriaRepository: {
                create: async () => {
                    throw new Error('DB caída');
                },
            },
        });

        const app = construirApp(servicioReal);
        const respuesta = await request(app).post('/api/auth/logout');

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.success, true);
    });
});
