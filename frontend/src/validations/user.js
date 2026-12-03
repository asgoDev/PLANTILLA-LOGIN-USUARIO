import { z } from 'zod';

export const ROLES = ['admin', 'usuario'];
/** Modos de alta del contrato (§3.2, S5): contraseña propia o invitación por correo. */
export const MODOS_ALTA = ['password', 'invitacion'];
const cedulaRegex = /^[VE]-\d{6,9}$/;
const telefonoRegex = /^(0(4(12|14|16|24|26)|2\d{2}))-\d{7}$/;

/** Campos editables del usuario: la actualización no incluye `cedula` ni `password`. */
const camposActualizables = {
  nombre: z
    .string({ required_error: 'El nombre es requerido' })
    .min(2, 'El nombre debe tener al menos 2 caracteres')
    .max(50, 'El nombre no puede exceder 50 caracteres')
    .trim(),
  apellido: z
    .string({ required_error: 'El apellido es requerido' })
    .min(2, 'El apellido debe tener al menos 2 caracteres')
    .max(50, 'El apellido no puede exceder 50 caracteres')
    .trim(),
  email: z
    .string({ required_error: 'El email es requerido' })
    .email('Email no válido')
    .trim()
    .toLowerCase(),
  role: z.enum(ROLES, {
    errorMap: () => ({ message: `El rol debe ser uno de: ${ROLES.join(', ')}` }),
  }),
  telefono: z
    .string()
    .trim()
    .regex(telefonoRegex, 'Formato de teléfono inválido. Use 04XX-XXXXXXX o 02XX-XXXXXXX')
    .optional()
    .or(z.literal(''))
    .transform(val => val === '' ? undefined : val),
  direccion: z
    .string()
    .trim()
    .max(200, 'La dirección no puede exceder 200 caracteres')
    .optional()
    .or(z.literal(''))
    .transform(val => val === '' ? undefined : val),
  fechaNacimiento: z
    .string({ required_error: 'La fecha de nacimiento es requerida' })
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha inválido. Use AAAA-MM-DD')
    .refine((val) => {
      if (!val) return false;
      const birthDate = new Date(val);
      if (isNaN(birthDate.getTime())) return false;
      const age = Math.floor(
        (Date.now() - birthDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000)
      );
      return age >= 18;
    }, 'El usuario debe ser mayor de edad'),
};

/**
 * Cédula: identidad del usuario en la plantilla.
 *
 * Solo viaja en el alta; `PUT /api/users/:id` la rechaza con 400 (S2), así que no
 * forma parte de `camposActualizables`.
 */
const cedula = z
  .string({ required_error: 'La cédula es requerida' })
  .regex(cedulaRegex, 'Formato de cédula inválido. Use V-12345678 o E-12345678')
  .trim();

/**
 * Alta de usuario.
 *
 * `modoAlta` decide si la contraseña la define el administrador (`password`, por
 * defecto) o si se envía una invitación por correo (`invitacion`, requiere transporte
 * de correo activo). Con `modoAlta: 'password'` la validación de la contraseña es la
 * de siempre, así que la UI sin transporte se comporta igual que antes de la migración.
 */
export const createUserSchema = z
  .object({
    ...camposActualizables,
    cedula,
    password: z
      .string({ required_error: 'La contraseña es requerida' })
      .optional(),
    modoAlta: z
      .enum(MODOS_ALTA, {
        errorMap: () => ({ message: `El modo de alta debe ser uno de: ${MODOS_ALTA.join(', ')}` }),
      })
      .default('password'),
  })
  .superRefine((datos, ctx) => {
    if (datos.modoAlta === 'password') {
      if (datos.password === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['password'],
          message: 'La contraseña es requerida',
        });
      } else if (datos.password.length < 8) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['password'],
          message: 'La contraseña debe tener al menos 8 caracteres',
        });
      }
      return;
    }

    // `modoAlta: 'invitacion'`: la contraseña la define el usuario desde el enlace.
    if (datos.password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['password'],
        message: 'El modo invitación no acepta contraseña',
      });
    }
  });

/**
 * Actualización de usuario.
 *
 * No incluye `cedula` (identidad inmutable: el backend la rechaza con 400), ni
 * `modoAlta` (solo aplica a la creación), ni exige contraseña. Si alguien enviara
 * `cedula`, Zod la descarta por no estar declarada.
 */
export const updateUserSchema = z
  .object(camposActualizables)
  .partial()
  .extend({
    password: z
      .string()
      .min(8, 'La contraseña debe tener al menos 8 caracteres')
      .optional()
      .or(z.literal('')),
    estado: z.enum(['activo', 'inactivo']).optional(),
  });
