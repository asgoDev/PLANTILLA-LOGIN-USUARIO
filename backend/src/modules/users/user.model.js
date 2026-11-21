import mongoose from "mongoose";

/**
 * Teléfono venezolano: prefijos fijos (0212, 0261…) o celulares (04XX-XXXXXXX).
 * Formato esperado: 04XX-XXXXXXX  |  02XX-XXXXXXX
 */
const TELEFONO_VE_REGEX = /^(0(4(12|14|16|22|24|26)|2\d{2}))-\d{7}$/;

/**
 * Modelo de los campos de dominio sobre la colección canónica `user` que administra
 * Better Auth (decisiones #6, #7, #8; enmiendas H-01 y R-24).
 *
 * - `_id: String` y `collection: 'user'`: Better Auth persiste ids de 32 caracteres
 *   alfanuméricos en la colección `user`. Sin esto, Mongoose leería/escribiría en
 *   `users` con `ObjectId` y ninguna consulta encontraría al usuario de la sesión.
 * - `strict: false`: convive con las columnas que agrega la librería
 *   (`emailVerified`, `image`, `banned`…) sin perderlas al leer ni al guardar.
 * - Sin `password` ni `comparePassword`: la credencial vive en la colección
 *   `account` y solo se modifica vía `auth.api` (S5, H-07). El único punto de
 *   creación es `provisionUser`.
 * - `name` = «nombre apellido», calculado en el punto de creación (decisión #8).
 */
const userSchema = new mongoose.Schema(
  {
    // ── Identidad ─────────────────────────────────────────────────────────
    _id: {
      type: String,
    },
    name: {
      type: String,
      trim: true,
    },
    nombre: {
      type: String,
      required: [true, "El nombre es requerido"],
      trim: true,
      maxlength: [50, "El nombre no puede superar 50 caracteres"],
    },
    apellido: {
      type: String,
      required: [true, "El apellido es requerido"],
      trim: true,
      maxlength: [50, "El apellido no puede superar 50 caracteres"],
    },
    cedula: {
      type: String,
      required: [true, "La cédula es requerida"],
      unique: true,
      trim: true,
      uppercase: true, // normalizar siempre a mayúsculas antes de guardar
      match: [
        /^[VE]-\d{6,9}$/,
        "Formato de cédula inválido. Use V-12345678 o E-12345678",
      ],
    },
    fechaNacimiento: {
      type: Date,
      required: [true, "La fecha de nacimiento es requerida"],
    },

    // ── Acceso ────────────────────────────────────────────────────────────
    debeCambiarPassword: {
      type: Boolean,
      default: false,
    },
    role: {
      type: String,
      enum: {
        values: ["admin", "usuario"],
        message: "El rol debe ser admin o usuario",
      },
      default: "usuario",
    },
    estado: {
      type: String,
      enum: {
        values: ["activo", "inactivo"],
        message: "El estado debe ser activo o inactivo",
      },
      default: "activo",
    },

    // ── Contacto ──────────────────────────────────────────────────────────
    email: {
      type: String,
      required: [true, "El correo electrónico es requerido"],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Correo electrónico inválido"],
    },
    telefono: {
      type: String,
      trim: true,
      default: null,
      match: [
        TELEFONO_VE_REGEX,
        "Formato de teléfono inválido. Use 04XX-XXXXXXX o 02XX-XXXXXXX",
      ],
    },
    direccion: {
      type: String,
      trim: true,
      maxlength: [200, "La dirección no puede superar 200 caracteres"],
      default: null,
    },
    fotoPerfil: {
      type: String,
      trim: true,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: false,
    collection: "user",
  },
);

// ── Índice compuesto para búsquedas frecuentes ────────────────────────────────
userSchema.index({ estado: 1, role: 1 });

const User = mongoose.model("User", userSchema);
export default User;
