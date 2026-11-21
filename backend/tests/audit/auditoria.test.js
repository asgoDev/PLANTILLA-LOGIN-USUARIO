/**
 * auditoria.test.js — S6: trazabilidad completa con `usuario_id` String.
 *
 * Todo se comprueba a través de `GET /api/auditoria` (el contrato del dashboard), así
 * que estas pruebas cubren de una vez la escritura, el `populate` sobre `_id` String,
 * el DTO sin `_id` y los filtros del administrador.
 *
 * Presupuesto de rate limiting: 4 inicios de sesión por HTTP en todo el archivo
 * (`authLimiter` permite 10 por IP y proceso) y 1 cambio de contraseña
 * (`passwordChangeLimiter` permite 5). Las sesiones que solo sirven de fixture se
 * crean con `sesionDirecta`, que no pasa por HTTP.
 *
 * Ningún valor sensible se imprime: las contraseñas solo se comparan por ausencia.
 */

import '../helpers/env.js';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import { consultarAuditoria, esIdString32, esperarLog } from '../helpers/auditoria.js';
import app from '../../src/server.js';
import {
    PASSWORD_VALIDA,
    crearUsuario,
    entrarComoAdmin,
    iniciarSesion,
    sesionDirecta,
} from '../helpers/auth.js';

const ADMIN = { email: 'admin@example.test', cedula: 'V-1111111' };
const CORREO = 'luis@example.test';
const CEDULA = 'V-2233445';

/** Contraseña nueva usada en el cambio propio (cumple la política del dominio). */
const PASSWORD_NUEVA = 'RenovadaSegura123';

let cookieAdmin;
let usuario;

before(conectarBD);
beforeEach(async () => {
    await limpiarBD();
    cookieAdmin = await entrarComoAdmin(ADMIN);
    usuario = await crearUsuario({ email: CORREO, cedula: CEDULA });
});
after(cerrarBD);

describe('login y logout', () => {
    it('registra LOGIN y LOGOUT con usuario_id String y populate sin _id', async () => {
        const sesion = await iniciarSesion(CORREO);
        assert.equal(sesion.respuesta.status, 200);

        const paginaLogin = await esperarLog(cookieAdmin, { accion: 'LOGIN' });
        assert.ok(paginaLogin, 'el login debe quedar auditado');

        const login = paginaLogin.data[0];
        assert.equal(login.usuario_id, undefined, 'el DTO solo expone `usuario`, no `usuario_id`');
        assert.equal(esIdString32(login.usuario.id), true, 'usuario.id debe ser String de 32 caracteres');
        assert.equal(login.usuario.id, usuario.id);
        assert.equal(login.usuario._id, undefined, 'el populate no debe filtrar `_id`');
        assert.equal(login.usuario.nombre, 'Ana', 'el populate trae los campos del usuario');
        assert.equal(login.usuario.email, CORREO);
        assert.equal(login.resultado, 'EXITOSO');

        const salida = await request(app).post('/api/auth/logout').set('Cookie', sesion.cookie);
        assert.equal(salida.status, 200);

        const paginaLogout = await esperarLog(cookieAdmin, { accion: 'LOGOUT' });
        assert.ok(paginaLogout, 'el logout debe quedar auditado');
        assert.equal(paginaLogout.data[0].usuario.id, usuario.id);
    });
});

describe('cambio de contraseña', () => {
    it('registra PASSWORD_CHANGE con origin self y sin contraseñas en detalles', async () => {
        const sesion = await iniciarSesion(CORREO);

        const cambio = await request(app)
            .put('/api/profile/password')
            .set('Cookie', sesion.cookie)
            .send({
                currentPassword: PASSWORD_VALIDA,
                newPassword: PASSWORD_NUEVA,
                confirmPassword: PASSWORD_NUEVA,
            });
        assert.equal(cambio.status, 200);

        const pagina = await esperarLog(cookieAdmin, { accion: 'PASSWORD_CHANGE' });
        assert.ok(pagina, 'el cambio propio debe quedar auditado');

        const log = pagina.data.find((fila) => fila.detalles?.origin === 'self');
        assert.ok(log, 'el origen debe ser self');
        assert.equal(log.usuario.id, usuario.id);
        assert.equal(log.detalles.body.newPassword, '[PROTEGIDO]');
        assert.equal(log.detalles.body.currentPassword, '[PROTEGIDO]');
        assert.equal(log.detalles.body.confirmPassword, '[PROTEGIDO]');

        const serializado = JSON.stringify(pagina.data);
        assert.equal(serializado.includes(PASSWORD_NUEVA), false, 'la contraseña nueva no se audita');
        assert.equal(serializado.includes(PASSWORD_VALIDA), false, 'la contraseña actual no se audita');
    });

    it('registra el reset administrativo con origin admin-reset sin la contraseña temporal', async () => {
        const reset = await request(app)
            .post(`/api/users/${usuario.id}/reset-password`)
            .set('Cookie', cookieAdmin)
            .send({ modo: 'temporal' });
        assert.equal(reset.status, 200);

        const temporal = reset.body.data.passwordTemporal;
        assert.equal(typeof temporal, 'string');

        const pagina = await esperarLog(cookieAdmin, { accion: 'PASSWORD_CHANGE' });
        assert.ok(pagina, 'el reset administrativo debe quedar auditado');

        const log = pagina.data.find((fila) => fila.detalles?.origin === 'admin-reset');
        assert.ok(log, 'el origen debe ser admin-reset');
        assert.equal(log.usuario.email, ADMIN.email, 'lo audita el administrador que ejecuta la acción');
        assert.equal(log.recurso_id, usuario.id, 'el recurso es el usuario reseteado');
        assert.equal(log.detalles.body.modo, 'temporal');
        assert.equal(log.detalles.body.passwordTemporal, undefined, 'la temporal no viaja en el body auditado');

        const serializado = JSON.stringify(pagina.data);
        assert.equal(serializado.includes(temporal), false, 'la contraseña temporal no se audita');
    });
});

describe('revocación de sesiones', () => {
    it('audita SESSION_REVOKE cuando un login nuevo invalida la sesión anterior', async () => {
        // Sesión previa creada sin HTTP (fixture): el login siguiente la revoca.
        await sesionDirecta(CORREO);

        const sesion = await iniciarSesion(CORREO);
        assert.equal(sesion.respuesta.status, 200);

        const pagina = await esperarLog(cookieAdmin, { accion: 'SESSION_REVOKE' });
        assert.ok(pagina, 'la revocación por login nuevo debe quedar auditada');

        const log = pagina.data[0];
        assert.equal(log.usuario.id, usuario.id, 'el revocado es el usuario que inicia sesión');
        assert.equal(log.detalles.motivo, 'nuevo-login');
        assert.equal(esIdString32(log.usuario.id), true);
    });

    it('audita SESSION_REVOKE en el endpoint administrativo de revocación', async () => {
        await sesionDirecta(CORREO);

        const respuesta = await request(app)
            .post(`/api/users/${usuario.id}/revoke-sessions`)
            .set('Cookie', cookieAdmin);
        assert.equal(respuesta.status, 200);

        const pagina = await esperarLog(cookieAdmin, { accion: 'SESSION_REVOKE' });
        assert.ok(pagina, 'la revocación administrativa debe quedar auditada');

        const log = pagina.data.find((fila) => fila.recurso_id === usuario.id);
        assert.ok(log, 'el recurso auditado es el usuario revocado');
        assert.equal(log.accion, 'SESSION_REVOKE');
        assert.equal(log.usuario.email, ADMIN.email, 'lo audita el administrador que ejecuta');
        // Sin body en el request y con `minimize` en su valor por defecto, `detalles`
        // puede no existir: la ausencia de `motivo` es justamente lo que distingue esta
        // revocación de la que provoca un login nuevo.
        assert.equal((log.detalles ?? {}).motivo, undefined, 'no es una revocación por login nuevo');
    });
});

describe('filtros del administrador', () => {
    it('acepta el id String de 32 caracteres, un término de búsqueda y no rompe con otros formatos', async () => {
        await iniciarSesion(CORREO);
        assert.ok(await esperarLog(cookieAdmin, { accion: 'LOGIN' }), 'debe existir al menos un login auditado');

        const porId = await consultarAuditoria(cookieAdmin, {
            accion: 'LOGIN',
            usuario_id: usuario.id,
        });
        assert.equal(porId.data.length, 1, 'el filtro por id String devuelve solo las filas del usuario');
        assert.equal(porId.data[0].usuario.id, usuario.id);

        const porNombre = await consultarAuditoria(cookieAdmin, {
            accion: 'LOGIN',
            usuario_id: 'Ana',
        });
        assert.equal(porNombre.data.length, 1, 'el filtro por nombre resuelve el usuario');
        assert.equal(porNombre.data[0].usuario.id, usuario.id);

        // Formatos que no son ids de 32 caracteres se tratan como término de búsqueda:
        // nunca producen un CastError (500) ni una lista completa por accidente.
        for (const termino of ['507f1f77bcf86cd799439011', 'zzz-no-existe', '']) {
            const respuesta = await request(app)
                .get('/api/auditoria')
                .query({ usuario_id: termino })
                .set('Cookie', cookieAdmin);
            assert.equal(respuesta.status, 200, `"${termino}" no debe romper la consulta`);
        }
    });
});
