/**
 * provision.test.js — alta dual de usuarios (S2, S5, H-06, H-07).
 *
 * Presupuesto de rate limiting: `authLimiter` permite 10 inicios de sesión por IP y
 * archivo; este archivo hace 1 (el del usuario recién creado, que es lo que se
 * prueba). El administrador se crea con `entrarComoAdmin` → `sesionDirecta` (sin HTTP).
 */

import '../helpers/env.js';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import app from '../../src/server.js';
import { buscarUsuario, getAuth } from '../../src/modules/auth/better-auth.js';
import ProvisionService from '../../src/modules/users/user.provision.service.js';
import { userRepository } from '../../src/container.js';
import { crearUsuario, entrarComoAdmin, iniciarSesion } from '../helpers/auth.js';

const ADMIN = { email: 'admin@example.test', cedula: 'V-1111111' };

/** Alta válida en modo `password`; cada prueba cambia lo que necesita. */
const altaValida = (extra = {}) => ({
    nombre: 'Luis',
    apellido: 'Gomez',
    cedula: 'V-2233445',
    fechaNacimiento: '1990-05-06',
    email: 'luis@example.test',
    password: 'Password123',
    ...extra,
});

let cookieAdmin;

const crear = (cuerpo) =>
    request(app).post('/api/users').set('Cookie', cookieAdmin).send(cuerpo);

const totalUsuarios = async () => {
    const respuesta = await request(app).get('/api/users').set('Cookie', cookieAdmin);
    assert.equal(respuesta.status, 200);
    return respuesta.body.pagination.total;
};

before(conectarBD);
beforeEach(async () => {
    await limpiarBD();
    cookieAdmin = await entrarComoAdmin(ADMIN);
});
after(cerrarBD);

describe('POST /api/users con modoAlta password', () => {
    it('crea el usuario con contraseña y lo deja con cambio obligatorio', async () => {
        const respuesta = await crear(altaValida());

        assert.equal(respuesta.status, 201);
        assert.equal(respuesta.body.success, true);
        assert.equal(respuesta.body.data.email, 'luis@example.test');
        assert.match(respuesta.body.data.id, /^[A-Za-z0-9]{32}$/);
        assert.equal(respuesta.body.data._id, undefined);
        // La contraseña no viaja nunca de vuelta
        assert.equal(JSON.stringify(respuesta.body).includes('Password123'), false);

        // El usuario creado puede autenticarse y arrastra el cambio obligatorio (S5)
        const sesion = await iniciarSesion('luis@example.test', 'Password123');
        assert.equal(sesion.respuesta.status, 200);
        assert.equal(sesion.respuesta.body.data.user.debeCambiarPassword, true);

        const bloqueado = await request(app).get('/api/users').set('Cookie', sesion.cookie);
        assert.equal(bloqueado.status, 403);
        assert.equal(bloqueado.body.code, 'PASSWORD_CHANGE_REQUIRED');
    });

    it('rechaza una contraseña débil con 400 y no crea el usuario', async () => {
        const respuesta = await crear(altaValida({ password: 'aaaaaaaa' }));

        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.errors.some((e) => e.campo === 'password'), true);
        assert.equal(await totalUsuarios(), 1);
    });

    it('exige la contraseña cuando modoAlta es password', async () => {
        const respuesta = await crear(altaValida({ modoAlta: 'password', password: undefined }));

        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.body.errors.some((e) => e.campo === 'password'), true);
        assert.equal(await totalUsuarios(), 1);
    });
});

describe('POST /api/users con modoAlta invitacion', () => {
    it('responde 409 EMAIL_NOT_CONFIGURED con el flag apagado y no crea ningún documento', async () => {
        const respuesta = await crear(altaValida({ modoAlta: 'invitacion', password: undefined }));

        assert.equal(respuesta.status, 409);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.code, 'EMAIL_NOT_CONFIGURED');
        assert.match(respuesta.body.message, /correo/i);

        // Ningún documento creado: el listado administrativo solo tiene al admin
        assert.equal(await totalUsuarios(), 1);
    });

    it('rechaza con 400 una contraseña en el cuerpo de una invitación', async () => {
        const respuesta = await crear(altaValida({ modoAlta: 'invitacion' }));

        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.errors.some((e) => e.campo === 'password'), true);
        assert.equal(await totalUsuarios(), 1);
    });
});

describe('atomicidad del alta con invitación (sin cuentas huérfanas)', () => {
    /** Datos válidos en modo invitación (sin contraseña). */
    const datosInvitacion = {
        nombre: 'Luis',
        apellido: 'Gomez',
        cedula: 'V-2233445',
        fechaNacimiento: new Date('1990-05-06'),
        email: 'luis@example.test',
    };

    /** Costura activada con un transporte controlado por la prueba. */
    const servicioCon = (sendInvitation) =>
        new ProvisionService({
            userRepository,
            emailService: { enabled: true, recuperacionHabilitada: true, sendInvitation },
        });

    /** Cuentas de credencial existentes (la del admin creado como fixture). */
    const cuentasDeCredencial = async () => {
        const contexto = await getAuth().$context;
        return (await contexto.adapter.findMany({ model: 'account' })).length;
    };

    it('revierte el alta cuando el transporte responde { enviado: false }', async () => {
        const cuentasAntes = await cuentasDeCredencial();

        await assert.rejects(
            servicioCon(async () => ({ enviado: false }))
                .provisionUser({ datos: datosInvitacion, modoAlta: 'invitacion', actorId: null }),
            (error) => {
                assert.equal(error.statusCode, 500);
                assert.equal(error.code, 'INVITATION_SEND_FAILED');
                assert.match(error.message, /invitación/i);
                return true;
            }
        );

        // Compensación: no queda usuario ni credencial; solo el admin del fixture
        assert.equal(await buscarUsuario(getAuth(), 'email', datosInvitacion.email), null);
        assert.equal(await cuentasDeCredencial(), cuentasAntes);
        assert.equal(await totalUsuarios(), 1);
    });

    it('revierte el alta cuando el transporte lanza y no filtra su mensaje', async () => {
        await assert.rejects(
            servicioCon(async () => {
                throw new Error('SMTP 550 relay denied');
            }).provisionUser({ datos: datosInvitacion, modoAlta: 'invitacion', actorId: null }),
            (error) => {
                assert.equal(error.statusCode, 500);
                assert.equal(error.code, 'INVITATION_SEND_FAILED');
                assert.equal(error.message.includes('SMTP'), false, 'sin detalle interno');
                return true;
            }
        );

        assert.equal(await buscarUsuario(getAuth(), 'email', datosInvitacion.email), null);
        assert.equal(await totalUsuarios(), 1);
    });

    it('mantiene la cuenta cuando el transporte confirma el envío', async () => {
        const usuario = await servicioCon(async () => ({ enviado: true }))
            .provisionUser({ datos: datosInvitacion, modoAlta: 'invitacion', actorId: null });

        assert.match(usuario.id, /^[A-Za-z0-9]{32}$/);
        assert.equal(await totalUsuarios(), 2);
    });
});

describe('unicidad de cédula y email', () => {
    it('responde 409 si la cédula ya está registrada', async () => {
        await crearUsuario({ email: 'previo@example.test', cedula: 'V-2233445' });

        const respuesta = await crear(altaValida({ email: 'otro@example.test' }));

        assert.equal(respuesta.status, 409);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.code, 'CEDULA_ALREADY_EXISTS');
        assert.equal(await totalUsuarios(), 2);
    });

    it('responde 409 si el email ya está registrado', async () => {
        await crearUsuario({ email: 'luis@example.test', cedula: 'V-9999999' });

        const respuesta = await crear(altaValida());

        assert.equal(respuesta.status, 409);
        assert.equal(respuesta.body.success, false);
        assert.equal(respuesta.body.code, 'EMAIL_ALREADY_EXISTS');
        assert.equal(await totalUsuarios(), 2);
    });
});
