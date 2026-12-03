/**
 * ip-cliente.test.js — IP de confianza (R-33, T6).
 *
 * Estas pruebas NO tocan ninguna base de datos ni leen `.env`: solo se importan
 * funciones puras y el middleware, que no abren conexiones.
 *
 * Contrato verificado:
 *   - `ipDelCliente` devuelve `req.ip` (lo que calcula Express con `trust proxy`),
 *     sin el prefijo `::ffff:`, y NUNCA lee cabeceras por su cuenta;
 *   - sin `req.ip` —o con un valor que no es una IP— devuelve `null`, nunca una
 *     cabecera del cliente;
 *   - el middleware SOBRESCRIBE `x-cliente-ip` con ese valor: una cabecera enviada
 *     por el cliente no sobrevive, y si no hay IP se borra;
 *   - `cabecerasDePeticion` reenvía a `auth.api` el mismo valor de confianza
 *     (`advanced.ipAddress.ipAddressHeaders` solo lee `x-cliente-ip`);
 *   - `resolverSaltosProxy` acepta un entero o `false`/`0` explícito y rechaza
 *     `true` (confiaría en cualquier cadena de proxies) y cualquier basura.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
    CABECERA_IP_CLIENTE,
    ipDelCliente,
    middlewareIpCliente,
    resolverSaltosProxy,
} from '../../src/shared/network/ip.js';
import { cabecerasDePeticion } from '../../src/modules/auth/better-auth.js';

/** IP del cliente en un rango documental (RFC 5737): nunca una IP real. */
const IP_PUBLICA = '203.0.113.7';

/** Petición mínima: solo lo que el helper puede mirar. */
const peticion = (ip, headers = {}) => ({ ip, headers: { ...headers } });

describe('ipDelCliente: solo la IP calculada por Express', () => {
    it('quita el prefijo IPv4 mapeado en IPv6', () => {
        assert.equal(ipDelCliente(peticion(`::ffff:${IP_PUBLICA}`)), IP_PUBLICA);
    });

    it('conserva una IPv6 real tal cual', () => {
        assert.equal(ipDelCliente(peticion('2001:db8::1')), '2001:db8::1');
    });

    it('devuelve null si no hay valor', () => {
        assert.equal(ipDelCliente(peticion(undefined)), null);
        assert.equal(ipDelCliente(peticion(null)), null);
        assert.equal(ipDelCliente(peticion('')), null);
        assert.equal(ipDelCliente(peticion('   ')), null);
        assert.equal(ipDelCliente({}), null);
    });

    it('no lee cabeceras por su cuenta', () => {
        const req = peticion(undefined, {
            'x-forwarded-for': IP_PUBLICA,
            'x-real-ip': IP_PUBLICA,
            [CABECERA_IP_CLIENTE]: IP_PUBLICA,
        });

        assert.equal(ipDelCliente(req), null);
    });

    it('devuelve null cuando el valor no tiene forma de IP', () => {
        // `trust proxy` mal calibrado dejaría pasar texto del cliente: no se propaga
        assert.equal(ipDelCliente(peticion('no-es-una-ip')), null);
        assert.equal(ipDelCliente(peticion(`${IP_PUBLICA}\r\nX-Inyectada: 1`)), null);
    });
});

describe('middlewareIpCliente: la cabecera propia se sobrescribe', () => {
    it('reemplaza el valor que envió el cliente y deja el resto de cabeceras igual', () => {
        const req = peticion(`::ffff:${IP_PUBLICA}`, {
            [CABECERA_IP_CLIENTE]: '10.0.0.99',
            'x-forwarded-for': '10.0.0.99',
            'user-agent': 'prueba',
        });

        middlewareIpCliente(req, {}, () => {});

        assert.equal(req.headers[CABECERA_IP_CLIENTE], IP_PUBLICA);
        assert.equal(req.headers['x-forwarded-for'], '10.0.0.99');
        assert.equal(req.headers['user-agent'], 'prueba');
    });

    it('borra la cabecera si no hay IP de confianza', () => {
        const req = peticion(undefined, { [CABECERA_IP_CLIENTE]: '10.0.0.99' });

        middlewareIpCliente(req, {}, () => {});

        assert.equal(CABECERA_IP_CLIENTE in req.headers, false);
    });

    it('llama a next() una sola vez y sin argumentos', () => {
        let llamadas = 0;
        let argumento = 'sin-llamar';

        middlewareIpCliente(peticion(IP_PUBLICA), {}, (error) => {
            llamadas += 1;
            argumento = error;
        });

        assert.equal(llamadas, 1);
        assert.equal(argumento, undefined);
    });
});

describe('cabecerasDePeticion: el wrapper reenvía la IP de confianza', () => {
    it('sobrescribe x-cliente-ip con la IP de Express, no con la del cliente', () => {
        const req = peticion(`::ffff:${IP_PUBLICA}`, {
            [CABECERA_IP_CLIENTE]: '10.0.0.99',
            'x-real-ip': '10.0.0.98',
            cookie: 'better-auth.session_token=prueba',
        });

        const cabeceras = cabecerasDePeticion(req);

        assert.equal(cabeceras.get(CABECERA_IP_CLIENTE), IP_PUBLICA);
        assert.equal(cabeceras.get('cookie'), 'better-auth.session_token=prueba');
    });

    it('no inventa la cabecera cuando no hay IP', () => {
        const req = peticion(undefined, { [CABECERA_IP_CLIENTE]: '10.0.0.99' });

        const cabeceras = cabecerasDePeticion(req);

        assert.equal(cabeceras.get(CABECERA_IP_CLIENTE), null);
    });

    it('la cabecera del middleware es la que llega al wrapper', () => {
        const req = peticion('198.51.100.4', { [CABECERA_IP_CLIENTE]: '10.0.0.99' });

        middlewareIpCliente(req, {}, () => {});

        assert.equal(cabecerasDePeticion(req).get(CABECERA_IP_CLIENTE), '198.51.100.4');
    });
});

describe('resolverSaltosProxy: número de saltos confiables', () => {
    it('usa 1 salto cuando no está configurado', () => {
        assert.equal(resolverSaltosProxy(undefined), 1);
        assert.equal(resolverSaltosProxy(undefined), 1, 'el valor por defecto es estable');
        assert.equal(resolverSaltosProxy(''), 1);
        assert.equal(resolverSaltosProxy('   '), 1);
    });

    it('acepta un entero explícito', () => {
        assert.equal(resolverSaltosProxy('2'), 2);
        assert.equal(resolverSaltosProxy(' 3 '), 3);
    });

    it('acepta false y 0 explícitos', () => {
        assert.equal(resolverSaltosProxy('false'), false);
        assert.equal(resolverSaltosProxy('FALSE'), false);
        assert.equal(resolverSaltosProxy('0'), false);
    });

    it('rechaza true: confiaría en cualquier cadena de proxies', () => {
        assert.equal(resolverSaltosProxy('true'), 1);
        assert.equal(resolverSaltosProxy('TRUE'), 1);
    });

    it('rechaza valores que no son un entero positivo', () => {
        for (const valor of ['-1', '1.5', 'dos', '2saltos', 'Infinity', 'NaN', {}]) {
            assert.equal(resolverSaltosProxy(valor), 1, `valor no válido: ${String(valor)}`);
        }
    });
});
