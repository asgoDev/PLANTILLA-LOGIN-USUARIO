import User from "./user.model.js";
import AppError from "../../shared/errors/AppError.js";

/**
 * Forma del `_id` que emite Better Auth: 32 caracteres alfanuméricos (S3, H-01).
 * Sustituye a la validación de `ObjectId` que bloqueaba los ids String.
 */
const ID_USUARIO_REGEX = /^[A-Za-z0-9]{32}$/;

/**
 * ¿Tiene el id la forma de un id de usuario?
 *
 * @param {unknown} id
 * @returns {boolean}
 */
export const esIdUsuarioValido = (id) =>
  typeof id === "string" && ID_USUARIO_REGEX.test(id);

/**
 * Valida la forma del id conservando el 400 `INVALID_USER_ID` del contrato:
 * un id malformado nunca llega a la base de datos.
 */
const validarId = (id) => {
  if (!esIdUsuarioValido(id)) {
    throw new AppError("ID de usuario inválido o no provisto.", 400, "INVALID_USER_ID");
  }
};

class UserRepository {
  async findOne(query, selectFields = "") {
    let q = User.findOne(query);
    if (selectFields) {
      q = q.select(selectFields);
    }
    return q;
  }

  async findById(id, selectFields = "") {
    validarId(id);
    let q = User.findById(id);
    if (selectFields) {
      q = q.select(selectFields);
    }
    return q;
  }

  async findPaginated({ filter = {}, skip = 0, limit = 20, sort = { createdAt: -1 } } = {}) {
    return User.find(filter)
      .skip(skip)
      .limit(limit)
      .sort(sort)
      .lean();
  }

  async countDocuments(filter = {}) {
    return User.countDocuments(filter);
  }

  async save(userDoc) {
    return userDoc.save();
  }

  async findByIdAndUpdate(id, data, options = { new: true }) {
    validarId(id);
    return User.findByIdAndUpdate(id, data, options);
  }
}

export default UserRepository;
