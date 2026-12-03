import { z } from "zod";
import { erroresDePoliticaPassword } from "../../shared/security/password.policy.js";

const CEDULA_REGEX = /^[VvEe]-\d{6,9}$/;
const TELEFONO_REGEX = /^(0(4(12|14|16|24|26)|2\d{2}))-\d{7}$/;

// ── Campos base reutilizables ─────────────────────────────────────────────────

const nombre = z
  .string({ required_error: "El nombre es requerido" })
  .trim()
  .min(1, "El nombre no puede estar vacío")
  .max(50, "El nombre no puede superar 50 caracteres");

const apellido = z
  .string({ required_error: "El apellido es requerido" })
  .trim()
  .min(1, "El apellido no puede estar vacío")
  .max(50, "El apellido no puede superar 50 caracteres");

const cedula = z
  .string({ required_error: "La cédula es requerida" })
  .trim()
  .toUpperCase()
  .regex(
    CEDULA_REGEX,
    "Formato de cédula inválido. Use V-12345678 o E-12345678",
  );

const fechaNacimiento = z
  .string({ required_error: "La fecha de nacimiento es requerida" })
  .date("Formato de fecha inválido. Use YYYY-MM-DD")
  .refine((val) => {
    const edad = Math.floor(
      (Date.now() - new Date(val).getTime()) / (365.25 * 24 * 60 * 60 * 1000),
    );
    return edad >= 18;
  }, "El usuario debe ser mayor de edad");

const email = z
  .string({ required_error: "El correo electrónico es requerido" })
  .trim()
  .toLowerCase()
  .email("Correo electrónico inválido");

/**
 * Política de contraseñas del dominio (§2.3 #25).
 *
 * Usa la misma fuente de verdad que `validatePasswordPolicy` (H-07): el mensaje del
 * 400 y el que aplica el servicio antes de `setUserPassword` son idénticos.
 */
export const userPasswordSchema = z
  .string({ required_error: "La contraseña es requerida" })
  .superRefine((valor, ctx) => {
    for (const mensaje of erroresDePoliticaPassword(valor)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: mensaje });
    }
  });

const role = z.enum(["admin", "usuario"], {
  errorMap: () => ({ message: "El rol debe ser admin o usuario" }),
});

const estado = z.enum(["activo", "inactivo"], {
  errorMap: () => ({ message: "El estado debe ser activo o inactivo" }),
});

const telefono = z
  .string()
  .trim()
  .regex(TELEFONO_REGEX, "Formato inválido. Use 04XX-XXXXXXX o 02XX-XXXXXXX")
  .nullable()
  .optional();

const direccion = z
  .string()
  .trim()
  .max(200, "La dirección no puede superar 200 caracteres")
  .nullable()
  .optional();

/** Modos de alta del contrato (§3.2): contraseña o invitación. */
export const modoAltaSchema = z.enum(["password", "invitacion"], {
  errorMap: () => ({ message: "El modo de alta debe ser 'password' o 'invitacion'" }),
});

// ── Schemas exportados ────────────────────────────────────────────────────────

/**
 * Creación: todos los campos obligatorios requeridos.
 *
 * `modoAlta` decide el camino (S5): en `password` la contraseña es obligatoria y
 * pasa la política; en `invitacion` el cuerpo no puede traer contraseña.
 */
export const createUserSchema = z
  .object({
    nombre,
    apellido,
    cedula,
    fechaNacimiento,
    email,
    password: userPasswordSchema.optional(),
    modoAlta: modoAltaSchema.default("password"),
    role: role.optional(),
    telefono,
    direccion,
    estado: estado.optional(),
  })
  .superRefine((datos, ctx) => {
    if (datos.modoAlta === "password" && !datos.password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["password"],
        message: "La contraseña es requerida",
      });
    }

    if (datos.modoAlta === "invitacion" && datos.password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["password"],
        message: "El modo invitación no acepta contraseña",
      });
    }
  });

/** Campos de actualización permitidos (sin `cedula` y sin `password`). */
const CAMPOS_ACTUALIZABLES = [
  "nombre",
  "apellido",
  "fechaNacimiento",
  "email",
  "role",
  "telefono",
  "direccion",
  "estado",
];

/** Mensajes específicos para los campos que el contrato prohíbe en la actualización. */
const CAMPOS_PROHIBIDOS = {
  cedula: "La cédula no se puede modificar una vez creado el usuario",
  password: "La contraseña no se actualiza por esta ruta",
  modoAlta: "El modo de alta solo aplica a la creación del usuario",
};

/**
 * Actualización: todos los campos permitidos son opcionales.
 *
 * Rechaza con 400 cualquier campo fuera de la whitelist; en particular `cedula` y
 * `password` (§3.2), que el modelo ya no administra. Es imprescindible porque el
 * modelo es `strict: false` sobre la colección de Better Auth: nada que no esté en
 * esta lista puede llegar a la base.
 */
export const updateUserSchema = z
  .object({
    nombre: nombre.optional(),
    apellido: apellido.optional(),
    fechaNacimiento: fechaNacimiento.optional(),
    email: email.optional(),
    role: role.optional(),
    telefono,
    direccion,
    estado: estado.optional(),
  })
  .passthrough()
  .superRefine((datos, ctx) => {
    for (const campo of Object.keys(datos)) {
      if (CAMPOS_ACTUALIZABLES.includes(campo)) continue;

      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [campo],
        message: CAMPOS_PROHIBIDOS[campo] ?? `El campo '${campo}' no se puede actualizar por esta ruta`,
      });
    }

    if (!CAMPOS_ACTUALIZABLES.some((campo) => datos[campo] !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [],
        message: "Debe enviar al menos un campo para actualizar",
      });
    }
  });

/**
 * Reset administrativo de contraseña (§3.2, S5).
 *
 * `temporal` (por defecto) genera una contraseña de un solo uso; `enlace` envía un
 * enlace de un solo uso y exige la costura de correo activa.
 */
export const resetPasswordSchema = z.object({
  modo: z
    .enum(["temporal", "enlace"], {
      errorMap: () => ({ message: "El modo debe ser 'temporal' o 'enlace'" }),
    })
    .default("temporal"),
});

/**
 * Query validada para el listado administrativo de usuarios.
 */
export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().safe().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  role: role.optional(),
  estado: estado.optional(),
});
