import { z } from 'zod';
import { erroresDePoliticaPassword } from '../../shared/security/password.policy.js';

const telefonoRegex = /^(0(4(12|14|16|22|24|26)|2\d{2}))-\d{7}$/;

/** Campos que el propio usuario puede editar (sin `email`, ver S2). */
const CAMPOS_ACTUALIZABLES = ['nombre', 'apellido', 'telefono', 'direccion', 'fotoPerfil'];

/**
 * `updateProfileSchema`
 *
 * El `email` es identidad y solo lo cambia un administrador (decisión #9, §3.2), así
 * que se rechaza con 400 en lugar de ignorarse. Cualquier campo fuera de la lista se
 * rechaza por la misma razón: el modelo es `strict: false` sobre la colección que
 * administra Better Auth y nada desconocido debe llegar a la base.
 */
export const updateProfileSchema = z
  .object({
    nombre: z
      .string()
      .min(2, 'El nombre debe tener al menos 2 caracteres')
      .max(50, 'El nombre no puede exceder 50 caracteres')
      .trim()
      .optional(),
    apellido: z
      .string()
      .min(2, 'El apellido debe tener al menos 2 caracteres')
      .max(50, 'El apellido no puede exceder 50 caracteres')
      .trim()
      .optional(),
    telefono: z
      .string()
      .trim()
      .regex(telefonoRegex, 'Formato de teléfono inválido. Use 04XX-XXXXXXX o 02XX-XXXXXXX')
      .optional()
      .or(z.literal(''))
      .nullable()
      .transform((val) => (val === '' ? null : val)),
    direccion: z
      .string()
      .trim()
      .max(200, 'La dirección no puede exceder 200 caracteres')
      .optional()
      .or(z.literal(''))
      .nullable()
      .transform((val) => (val === '' ? null : val)),
    fotoPerfil: z
      .string()
      .trim()
      .url('URL de foto inválida')
      .optional()
      .or(z.literal(''))
      .nullable()
      .transform((val) => (val === '' ? null : val)),
  })
  .passthrough()
  .superRefine((datos, ctx) => {
    for (const campo of Object.keys(datos)) {
      if (CAMPOS_ACTUALIZABLES.includes(campo)) continue;

      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [campo],
        message:
          campo === 'email'
            ? 'El correo electrónico solo lo puede cambiar un administrador'
            : `El campo '${campo}' no se puede actualizar por esta ruta`,
      });
    }
  });

export const updatePhotoSchema = z.object({
  fotoPerfil: z
    .string()
    .trim()
    .optional()
    .or(z.literal(''))
    .nullable()
    .transform((val) => (val === '' ? null : val)),
});

/**
 * changePasswordSchema
 *
 * Valida el cuerpo de la solicitud de cambio de contraseña del propio usuario.
 * - currentPassword: mínimo 8 caracteres (mismo requisito que el schema del modelo)
 * - newPassword: política de fortaleza completa, con la fuente de verdad compartida
 *   (`password.policy.js`) que además aplica el servicio antes de la librería (H-07)
 * - confirmPassword: debe coincidir exactamente con newPassword
 *
 * Reglas de negocio (refine):
 *  1. newPassword debe ser diferente a currentPassword
 *  2. confirmPassword debe ser igual a newPassword
 */
export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({ required_error: 'La contraseña actual es requerida' })
      .min(8, 'La contraseña debe tener al menos 8 caracteres'),
    newPassword: z
      .string({ required_error: 'La nueva contraseña es requerida' })
      .superRefine((valor, ctx) => {
        for (const mensaje of erroresDePoliticaPassword(valor)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: mensaje });
        }
      }),
    confirmPassword: z
      .string({ required_error: 'La confirmación de contraseña es requerida' })
      .min(1, 'Confirme su nueva contraseña'),
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'La nueva contraseña debe ser diferente a la contraseña actual',
    path: ['newPassword'],
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });
