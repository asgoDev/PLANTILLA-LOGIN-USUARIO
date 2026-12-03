import AppError from '../../shared/errors/AppError.js';
import { toUserDTO } from '../../shared/dtos/user.dto.js';
import { nombreCompleto } from '../users/user.provision.service.js';

/**
 * Servicio de perfil del usuario autenticado.
 *
 * El email ya no es editable desde aquí (§3.2, decisión #9): la identidad la cambia
 * solo un administrador. La contraseña se delega en Better Auth con revocación
 * global de sesiones (S4, R-02).
 */
class ProfileService {
  constructor({ userRepository, authService }) {
    this.userRepo = userRepository;
    this.authService = authService ?? null;
  }

  /**
   * Obtiene la información de perfil del usuario autenticado.
   * @param {string} userId
   */
  async getProfile(userId) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new AppError('Usuario no encontrado.', 404, 'USER_NOT_FOUND');
    }
    return toUserDTO(user);
  }

  /**
   * Actualiza los datos permitidos del perfil del usuario autenticado.
   * @param {string} userId
   * @param {object} data
   */
  async updateProfile(userId, data) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new AppError('Usuario no encontrado.', 404, 'USER_NOT_FOUND');
    }

    // Campos editables por el propio usuario (sin `email`, ver S2)
    const allowedFields = ['nombre', 'apellido', 'telefono', 'direccion', 'fotoPerfil'];
    for (const field of allowedFields) {
      if (data[field] !== undefined) {
        user[field] = data[field];
      }
    }

    // `name` es el campo que consume Better Auth: se recalcula en el mismo lugar que
    // en el alta para que no quede desincronizado (decisión #8).
    if (data.nombre !== undefined || data.apellido !== undefined) {
      user.name = nombreCompleto(user.nombre, user.apellido);
    }

    await this.userRepo.save(user);

    return toUserDTO(user);
  }

  /**
   * Actualiza exclusivamente la foto de perfil del usuario.
   * @param {string} userId
   * @param {string|null} fotoPerfil
   */
  async updatePhoto(userId, fotoPerfil) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new AppError('Usuario no encontrado.', 404, 'USER_NOT_FOUND');
    }

    user.fotoPerfil = fotoPerfil || null;
    await this.userRepo.save(user);

    return toUserDTO(user);
  }

  /**
   * Cambia la contraseña del usuario autenticado verificando la contraseña actual.
   *
   * SEGURIDAD:
   *  - Requiere la contraseña actual para autorizar el cambio (previene abuso de
   *    sesiones robadas); la verificación la hace Better Auth.
   *  - `validatePasswordPolicy` se aplica antes de la librería (H-07).
   *  - Revoca todas las sesiones abiertas y emite una sesión nueva: las cookies
   *    resultantes se devuelven al controlador para reenviarlas.
   *
   * @param {string} userId
   * @param {{ currentPassword: string, newPassword: string }} datos
   * @param {{ headers: Headers }} opciones
   * @returns {Promise<{ setCookies: string[] }>}
   */
  async changePassword(userId, { currentPassword, newPassword }, { headers } = {}) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new AppError('Usuario no encontrado.', 404, 'USER_NOT_FOUND');
    }

    const { setCookies } = await this.authService.cambiarPasswordPropia({
      currentPassword,
      newPassword,
      headers,
    });

    // El cambio obligatorio queda cumplido en el mismo momento del cambio
    user.debeCambiarPassword = false;
    await this.userRepo.save(user);

    return { setCookies };
  }
}

export default ProfileService;
