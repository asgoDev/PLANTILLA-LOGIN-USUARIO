import { z } from 'zod';

/** Cédula con prefijo: V-1234567 / E-12345678 */
const CEDULA_CON_PREFIJO = /^[VvEe]-\d{6,9}$/;

/** Cédula sin prefijo: solo dígitos. `auth.service.js` le antepone `V-`. */
const CEDULA_SIN_PREFIJO = /^\d{6,9}$/;

const EMAIL_REGEX  = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * loginSchema
 *
 * El identifier puede ser email o cédula (V-XXXXXXX / E-XXXXXXX), con o sin prefijo.
 * La validación del formato ocurre aquí, en la capa de validación,
 * no en el servicio — así el query de Mongo nunca recibe un valor malformado.
 */
export const loginSchema = z.object({
    identifier: z
        .string({ required_error: 'El email o cédula es requerido' })
        .min(1, 'Ingrese su email o cédula')
        .trim()
        .refine(
            (val) =>
                EMAIL_REGEX.test(val) ||
                CEDULA_CON_PREFIJO.test(val) ||
                CEDULA_SIN_PREFIJO.test(val),
            'Ingrese un email válido o una cédula en formato V-1234567'
        ),
    password: z
        .string({ required_error: 'La contraseña es requerida' })
        .min(8, 'La contraseña debe tener al menos 8 caracteres'),
});
