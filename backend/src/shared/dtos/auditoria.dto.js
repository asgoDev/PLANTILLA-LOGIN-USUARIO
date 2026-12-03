/**
 * auditoria.dto.js
 *
 * Funciones de mapeo que convierten documentos de la colección Auditoría
 * a objetos planos con contrato explícito.
 *
 * Maneja tanto el campo `usuario_id` sin poblar (String de 32 caracteres, o `null`)
 * como poblado (sub-objeto con nombre, apellido, email, cedula). El `_id` del usuario
 * poblado se normaliza a `id`: el contrato nunca expone `_id` (§3.3).
 */

/**
 * DTO de un registro de auditoría.
 *
 * @param {object} log - Documento Mongoose o objeto plano (.lean() + populate)
 * @returns {object}
 */
export function toAuditoriaDTO(log) {
  // usuario_id puede venir sin poblar (solo el id String de 32 caracteres) o con
  // populate (objeto del usuario). El adapter de Better Auth y el de Mongoose no
  // coinciden en la clave del id, así que se acepta `_id` o `id`.
  let usuario = null;
  if (log.usuario_id) {
    const u = log.usuario_id;
    // Si es un objeto completo (populate ejecutado)
    if (typeof u === 'object' && u !== null && !Buffer.isBuffer(u)) {
      usuario = {
        id:       String(u._id ?? u.id),
        nombre:   u.nombre   ?? null,
        apellido: u.apellido ?? null,
        email:    u.email    ?? null,
        cedula:   u.cedula   ?? null,
      };
    } else {
      // Sin populate: el id String se expone tal cual
      usuario = { id: String(u) };
    }
  }

  return {
    id:         String(log._id ?? log.id),
    modulo:     log.modulo,
    accion:     log.accion,
    resultado:  log.resultado,
    statusCode: log.statusCode ?? null,
    metodo:     log.metodo     ?? null,
    url:        log.url        ?? null,
    recurso_id: log.recurso_id ?? null,
    usuario,
    ip:         log.ip         ?? null,
    userAgent:  log.userAgent  ?? null,
    detalles:   log.detalles   ?? null,
    fecha:      log.fecha,
  };
}

/**
 * Transforma un array de registros de auditoría.
 *
 * @param {object[]} logs
 * @returns {object[]}
 */
export function toAuditoriaListDTO(logs) {
  return logs.map(toAuditoriaDTO);
}
