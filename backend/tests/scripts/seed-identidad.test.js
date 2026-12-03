/**
 * seed-identidad.test.js — el seed no inventa la identidad del administrador.
 *
 * Hallazgo de la revisión de T3: con SEED_EMAIL y SEED_CEDULA sin definir, el seed
 * caía en `admin@plantilla.local` / `V-12345678`, una identidad pública que todo
 * deploy compartiría. Ahora esas dos variables son obligatorias.
 *
 * Sin base de datos ni `.env`: se pasa el entorno como argumento.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { datosAdminDesdeEntorno } from '../../scripts/seed.js';

describe('datosAdminDesdeEntorno: identidad obligatoria', () => {
    it('falla si falta SEED_EMAIL', () => {
        assert.throws(
            () => datosAdminDesdeEntorno({ SEED_CEDULA: 'V-1234567' }),
            /SEED_EMAIL y SEED_CEDULA son obligatorias/,
        );
    });

    it('falla si falta SEED_CEDULA', () => {
        assert.throws(
            () => datosAdminDesdeEntorno({ SEED_EMAIL: 'ana@example.test' }),
            /SEED_EMAIL y SEED_CEDULA son obligatorias/,
        );
    });

    it('no inventa un correo ni una cédula por defecto', () => {
        assert.throws(() => datosAdminDesdeEntorno({}));
    });

    it('usa los valores del entorno cuando están definidos', () => {
        const datos = datosAdminDesdeEntorno({
            SEED_EMAIL: 'ana@example.test',
            SEED_CEDULA: 'V-1234567',
            SEED_NOMBRE: 'Ana',
            SEED_APELLIDO: 'Perez',
        });

        assert.equal(datos.email, 'ana@example.test');
        assert.equal(datos.cedula, 'V-1234567');
        assert.equal(datos.nombre, 'Ana');
        assert.equal(datos.apellido, 'Perez');
        assert.equal(datos.role, 'admin');
        assert.equal(datos.estado, 'activo');
    });
});
