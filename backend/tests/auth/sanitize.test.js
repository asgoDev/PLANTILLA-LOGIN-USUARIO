/**
 * sanitize.test.js — H-04 / R-35: `mongoSanitize()` debe correr DESPUÉS de `express.json()`.
 *
 * Por qué esta prueba es autocontenida (no usa la colección de auditoría):
 *  - La auditoría pertenece a T3; T1 no debe depender de su modelo ni de su escritura.
 *  - Reproducción observada del fallo anterior: con un body que solo tenía `$where`,
 *    el saneador deja `req.body = {}`; el documento de auditoría se inserta sin
 *    `detalles.body` porque Mongoose aplica `minimize: true` y descarta objetos vacíos.
 *    Es decir, el body llegaba saneado, pero un `{}` no es observable en el documento.
 *
 * Comportamiento real de `express-mongo-sanitize@2.2.0` con opciones por defecto:
 * las claves con operador se **eliminan** del body; no se renombran a `_where`
 * (el renombrado solo ocurre si se configura `replaceWith`). Por eso la aserción de
 * H-04 es "la clave con operador no llega a la ruta", que es lo que exige la enmienda,
 * y no el nombre resultante. No se configura `replaceWith`: eliminarla ya neutraliza
 * la inyección y el contrato no pide renombrado.
 *
 * Puente T1→T3 (estado intermedio conocido, no se oculta):
 *  - `auditoria.model.js` sigue declarando `usuario_id` como `ObjectId` con `ref:'User'`
 *    mientras Better Auth emite ids String de 32 caracteres, y el body saneado a `{}`
 *    desaparece del documento por `minimize: true`. Las escrituras de auditoría de
 *    peticiones autenticadas pueden quedar sin `usuario_id`/`detalles.body` hasta que
 *    T3 migre el modelo de auditoría a `usuario_id: String` y ajuste `detalles`.
 *    Nada de eso altera la garantía de H-04, que es el orden de los middleware.
 */

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoSanitize from 'express-mongo-sanitize';
import request from 'supertest';

import app from '../../src/server.js';

/** Claves de primer nivel de un body (nunca se imprime ningún valor). */
const claves = (cuerpo) => Object.keys(cuerpo ?? {});

/** Construye una app mínima con un par de middleware y una ruta de eco del body. */
const appConEco = (middlewares) => {
    const mini = express();
    for (const middleware of middlewares) mini.use(middleware);
    mini.post('/eco', (req, res) => res.json({ claves: claves(req.body) }));
    mini.use((_req, res) => res.status(404).json({ claves: [] }));
    return mini;
};

describe('orden de express.json() y mongoSanitize() (H-04)', () => {
    it('con express.json() antes de mongoSanitize() la clave con operador no llega a la ruta', async () => {
        const mini = appConEco([express.json({ limit: '1mb' }), mongoSanitize()]);

        const respuesta = await request(mini)
            .post('/eco')
            .set('Content-Type', 'application/json')
            .send({ camisa: 'roja', $where: 'this.password.length > 0', 'a.b': 1 });

        assert.equal(respuesta.status, 200);
        assert.equal(respuesta.body.claves.includes('$where'), false, '$where no debe llegar a la ruta');
        assert.equal(respuesta.body.claves.some((clave) => clave.startsWith('$')), false, 'ninguna clave con $');
        assert.equal(respuesta.body.claves.includes('camisa'), true, 'el payload legítimo se conserva');
    });

    it('control: con mongoSanitize() antes de express.json() la clave con operador sí llega a la ruta', async () => {
        const mini = appConEco([mongoSanitize(), express.json({ limit: '1mb' })]);

        const respuesta = await request(mini)
            .post('/eco')
            .set('Content-Type', 'application/json')
            .send({ camisa: 'roja', $where: 'this.password.length > 0' });

        assert.equal(respuesta.status, 200);
        // Diferencial: demuestra que lo que neutraliza la inyección es el orden, no otra capa
        assert.equal(respuesta.body.claves.includes('$where'), true, 'con el orden invertido el body no se sanea');
    });

    it('la app real monta express.json() antes de mongoSanitize()', () => {
        const pila = app._router?.stack ?? app.router?.stack ?? [];

        const indiceJson = pila.findIndex((capa) => capa.name === 'jsonParser');
        const indiceCookie = pila.findIndex((capa) => capa.name === 'cookieParser');

        assert.notEqual(indiceJson, -1, 'la app real debe montar express.json()');
        assert.notEqual(indiceCookie, -1, 'la app real debe montar cookieParser()');
        assert.ok(indiceJson < indiceCookie, 'express.json() va antes de cookieParser()');

        // El saneador es el middleware anónimo que vive entre el parser JSON y cookieParser.
        const saneador = pila.slice(indiceJson + 1, indiceCookie)
            .find((capa) => typeof capa.handle === 'function' && capa.handle.toString() === mongoSanitize().toString());

        assert.ok(
            saneador,
            'mongoSanitize() debe estar montado después de express.json() (H-04 / R-35)'
        );
    });
});
