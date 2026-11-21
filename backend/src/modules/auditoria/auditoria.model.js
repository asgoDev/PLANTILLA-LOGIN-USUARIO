import mongoose from 'mongoose';

/**
 * Acciones auditables (S6).
 *
 * `PASSWORD_CHANGE` lleva `detalles.origin` (`'self' | 'admin-reset'`) y
 * `SESSION_REVOKE` distingue la revocación administrativa (`detalles` sin `motivo`)
 * de la que provoca un login nuevo (`detalles.motivo = 'nuevo-login'`).
 */
export const ACCIONES_AUDITORIA = [
  'CREAR',
  'ACTUALIZAR',
  'ELIMINAR',
  'LOGIN',
  'LOGOUT',
  'ACCESO_DENEGADO',
  'PASSWORD_CHANGE',
  'SESSION_REVOKE',
];

/**
 * Schema de Auditoría
 *
 * Campos de primer nivel tipados e indexados para permitir queries útiles
 * sin depender de buscar dentro de un bloque Mixed.
 *
 * detalles.body  → payload sanitizado del request (PII enmascarada, sin passwords)
 * detalles.error → mensaje de error si el resultado fue FALLIDO
 * detalles.origin → 'self' | 'admin-reset' en PASSWORD_CHANGE (S6)
 *
 * `minimize` se deja en su valor por defecto (`true`) a propósito: si el body
 * auditado queda vacío (por ejemplo, `mongoSanitize` eliminó la única clave con
 * operador), no se persiste un `detalles.body = {}` sin información. Es una
 * decisión, no un efecto colateral: `detalles.body` ausente significa «no había
 * payload que auditar» y no cambia ninguna garantía de la auditoría.
 */
const auditoriaSchema = new mongoose.Schema(
  {
    // ── Quién ─────────────────────────────────────────────────────────────
    // Better Auth emite ids String de 32 caracteres alfanuméricos (H-01), así que la
    // referencia se declara como String: con `ObjectId` el valor no se podía guardar
    // y el `populate` contra la colección `user` fallaba por incompatibilidad de tipos.
    // No requiere un índice adicional: `_id` de `user` ya es único y consultado.
    usuario_id: {
      type: String,
      ref: 'User',
      default: null,
      index: true,
    },

    // ── Qué ───────────────────────────────────────────────────────────────
    accion: {
      type: String,
      enum: ACCIONES_AUDITORIA,
      required: true,
    },
    modulo: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },

    // ── Resultado ─────────────────────────────────────────────────────────
    resultado: {
      type: String,
      enum: ['EXITOSO', 'FALLIDO'],
      required: true,
    },
    statusCode: {
      type: Number,
      required: true,
    },

    // ── Contexto HTTP ─────────────────────────────────────────────────────
    recurso_id: {
      // ID del recurso afectado extraído de req.params.id o la respuesta
      type: String,
      default: null,
    },
    url: {
      type: String,
      required: true,
    },
    metodo: {
      type: String,
      required: true,
    },
    ip: {
      type: String,
      default: null,
    },
    userAgent: {
      type: String,
      default: null,
    },

    // ── Payload libre ─────────────────────────────────────────────────────
    detalles: {
      // body sanitizado, mensaje de error, datos anteriores/nuevos, etc.
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    // ── Cuándo ────────────────────────────────────────────────────────────
    fecha: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    versionKey: false,
  }
);

// ── Índices compuestos para las queries más frecuentes ────────────────────────
auditoriaSchema.index({ usuario_id: 1, fecha: -1 });
auditoriaSchema.index({ modulo: 1, fecha: -1 });
auditoriaSchema.index({ resultado: 1, fecha: -1 });
auditoriaSchema.index({ statusCode: 1, fecha: -1 });

const Auditoria = mongoose.model('Auditoria', auditoriaSchema);
export default Auditoria;
