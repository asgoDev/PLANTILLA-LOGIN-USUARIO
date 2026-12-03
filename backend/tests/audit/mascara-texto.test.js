/**
 * mascara-texto.test.js — la PII dentro de un mensaje de error también se enmascara.
 *
 * Hallazgo de la revisión de T3: `sanitizeBody` filtra por nombre de clave, así que
 * `detalles.error.message` se guardaba tal cual. Un mensaje que repita el correo o la
 * cédula enviados quedaba en claro en la colección de auditoría.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { mascararTexto } from '../../src/shared/middleware/audit.middleware.js';

describe('mascararTexto: PII en texto libre', () => {
    it('enmascara un correo electrónico', () => {
        const salida = mascararTexto('El correo ana.perez@example.test ya está registrado.');

        assert.equal(salida.includes('ana.perez'), false);
        assert.equal(salida.includes('example.test'), false);
        assert.match(salida, /\[PROTEGIDO\]/);
    });

    it('enmascara una cédula venezolana', () => {
        const salida = mascararTexto('La cédula V-12345678 no se puede modificar.');

        assert.equal(salida.includes('V-12345678'), false);
        assert.match(salida, /\[PROTEGIDO\]/);
    });

    it('enmascara varias apariciones y respeta la mayúscula', () => {
        const salida = mascararTexto('V-12345678 y v-9876543 chocan con E-5555555.');

        assert.equal(/[VE]-\d{6,9}/i.test(salida), false);
    });

    it('no toca un mensaje sin PII', () => {
        assert.equal(mascararTexto('Credenciales inválidas.'), 'Credenciales inválidas.');
    });

    it('devuelve el valor intacto si no es texto', () => {
        assert.equal(mascararTexto(undefined), undefined);
        assert.equal(mascararTexto(null), null);
        assert.deepEqual(mascararTexto({ a: 1 }), { a: 1 });
    });
});
