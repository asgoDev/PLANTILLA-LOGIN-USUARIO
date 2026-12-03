/**
 * seed.test.js — R-04 / S5: el seed crea el admin con `provisionUser`.
 *
 * Comprueba que la contraseña de la semilla nunca se escribe en claro (ni en `user`
 * ni en ninguna parte del documento), que el admin nace con cambio obligatorio y
 * que no se duplica si ya existe uno.
 */

import '../helpers/env.js';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import mongoose from 'mongoose';

import { cerrarBD, conectarBD, limpiarBD } from '../helpers/db.js';
import { provisionService, userRepository } from '../../src/container.js';
import { sembrarAdmin, validarPasswordSeed } from '../../scripts/seed.js';

/** Contraseña de semilla de prueba: cumple la política y no es un valor conocido. */
const PASSWORD_SEMILLA = 'SemillaFuerte123';

/** Datos del admin de la semilla, equivalentes a los que arma el CLI. */
const DATOS = {
    nombre: 'Admin',
    apellido: 'Sistema',
    cedula: 'V-12345678',
    email: 'admin@plantilla.local',
    fechaNacimiento: '1990-01-01',
    role: 'admin',
    estado: 'activo',
};

describe('validación de SEED_PASSWORD (R-04)', () => {
    it('rechaza la contraseña ausente o vacía', () => {
        assert.throws(() => validarPasswordSeed(undefined), /SEED_PASSWORD/);
        assert.throws(() => validarPasswordSeed('   '), /SEED_PASSWORD/);
    });

    it('rechaza los valores predeterminados conocidos', () => {
        assert.throws(() => validarPasswordSeed('admin123!'), /predeterminada/);
        assert.throws(() => validarPasswordSeed('ContrasenaSegura123!'), /predeterminada/);
    });

    it('rechaza una contraseña que no cumple la política', () => {
        assert.throws(() => validarPasswordSeed('debil'), /política/);
    });

    it('acepta una contraseña fuerte y devuelve el mismo valor', () => {
        assert.equal(validarPasswordSeed(PASSWORD_SEMILLA), PASSWORD_SEMILLA);
    });
});

describe('sembrarAdmin (S5)', () => {
    before(conectarBD);
    beforeEach(limpiarBD);
    after(cerrarBD);

    it('crea un admin con cambio obligatorio y sin contraseña en claro', async () => {
        const resultado = await sembrarAdmin({
            provisionService,
            userRepository,
            password: PASSWORD_SEMILLA,
            datos: DATOS,
        });

        assert.equal(resultado.creado, true);
        assert.equal(resultado.usuario.role, 'admin');
        assert.equal(resultado.usuario.email, DATOS.email);

        const documento = await mongoose.connection.db
            .collection('user')
            .findOne({ email: DATOS.email });

        assert.ok(documento, 'el usuario debe existir en la colección canónica');
        assert.equal(typeof documento._id, 'string');
        assert.equal(documento._id.length, 32, 'el id debe ser String de 32 caracteres');
        assert.equal(documento.role, 'admin');
        assert.equal(documento.estado, 'activo');
        assert.equal(documento.debeCambiarPassword, true, 'debe forzar el cambio en el primer login');
        assert.equal(documento.emailVerified, true, 'sin proveedor de correo la cuenta nace verificada');
        assert.equal('password' in documento, false, 'el documento no guarda contraseñas');
        assert.equal('cargo' in documento, false, 'el campo cargo se retira del modelo');

        // La credencial vive hasheada en `account`; nunca en claro
        const cuenta = await mongoose.connection.db
            .collection('account')
            .findOne({ userId: documento._id });
        assert.ok(cuenta, 'debe existir la credencial en `account`');
        assert.equal(typeof cuenta.password, 'string');
        assert.notEqual(cuenta.password, PASSWORD_SEMILLA, 'la contraseña no se guarda en claro');
        assert.equal(JSON.stringify(documento).includes(PASSWORD_SEMILLA), false);
    });

    it('no crea un segundo admin si ya existe uno', async () => {
        const primero = await sembrarAdmin({
            provisionService,
            userRepository,
            password: PASSWORD_SEMILLA,
            datos: DATOS,
        });
        assert.equal(primero.creado, true);

        const segundo = await sembrarAdmin({
            provisionService,
            userRepository,
            password: PASSWORD_SEMILLA,
            datos: { ...DATOS, email: 'otro-admin@plantilla.local', cedula: 'V-9999999' },
        });

        assert.equal(segundo.creado, false);
        const admins = await mongoose.connection.db
            .collection('user')
            .countDocuments({ role: 'admin' });
        assert.equal(admins, 1);
    });
});
