import { z } from 'zod';

const CEDULA_REGEX = /^[VvEe]-\d{6,9}$/;
const CEDULA_DIGITS_REGEX = /^\d{6,9}$/;
const EMAIL_REGEX  = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const loginSchema = z.object({
  identifier: z
    .string({ required_error: 'El email o cédula es requerido' })
    .min(1, 'Ingrese su email o cédula')
    .trim()
    .refine(
      (val) => EMAIL_REGEX.test(val) || CEDULA_REGEX.test(val) || CEDULA_DIGITS_REGEX.test(val),
      'Ingrese un email válido, una cédula en formato V-12345678 o solo números'
    ),
  password: z
    .string({ required_error: 'La contraseña es requerida' })
    .min(8, 'La contraseña debe tener al menos 8 caracteres'),
});

/**
 * Recuperación autoservicio (solo cuando `recoveryEnabled` es `true`).
 *
 * `forgotPasswordSchema`: basta un correo válido; la respuesta es genérica para no
 * revelar si la cuenta existe.
 */
export const forgotPasswordSchema = z.object({
  email: z
    .string({ required_error: 'El correo electrónico es requerido' })
    .email('Correo electrónico inválido')
    .trim()
    .toLowerCase(),
});

/**
 * `resetPasswordSchema`: enlace de un solo uso + nueva contraseña con la misma
 * política del dominio (8+, mayúscula, minúscula y número).
 */
export const resetPasswordSchema = z
  .object({
    token: z.string({ required_error: 'El enlace no contiene un token válido' }).min(1, 'El enlace no contiene un token válido'),
    newPassword: z
      .string({ required_error: 'La nueva contraseña es requerida' })
      .min(8, 'La contraseña debe tener al menos 8 caracteres')
      .regex(/[a-z]/, 'Debe contener al menos una letra minúscula')
      .regex(/[A-Z]/, 'Debe contener al menos una letra mayúscula')
      .regex(/[0-9]/, 'Debe contener al menos un número'),
    confirmPassword: z
      .string({ required_error: 'Confirme su nueva contraseña' })
      .min(1, 'Confirme su nueva contraseña'),
  })
  .refine((datos) => datos.newPassword === datos.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });

