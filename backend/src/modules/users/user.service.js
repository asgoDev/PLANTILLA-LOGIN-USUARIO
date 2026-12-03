import AppError from "../../shared/errors/AppError.js";
import { toUserDTO, toUserListDTO } from "../../shared/dtos/user.dto.js";
import { emailNoConfigurado } from "../../shared/email/email.service.js";
import { generarPasswordTemporal } from "../../shared/security/password.policy.js";
import { nombreCompleto } from "./user.provision.service.js";

/**
 * Servicio de usuarios (S2, S4, S5).
 *
 * La creación NO vive aquí: se delega en `provisionUser`, el único punto de alta.
 * Las escrituras de credenciales y la revocación de sesiones se delegan en
 * `authService`, que habla con `auth.api` (H-06).
 */
class UserService {
  constructor({ userRepository, authService, provisionService, emailService }) {
    this.userRepo = userRepository;
    this.authService = authService ?? null;
    this.provisionService = provisionService ?? null;
    this.emailService = emailService ?? null;
  }

  /**
   * Obtiene todos los usuarios paginados y filtrados.
   */
  async getUsers({ page = 1, limit = 20, role, estado } = {}) {
    const filter = {};
    if (role) filter.role = role;
    if (estado) filter.estado = estado;

    const skip = (Number(page) - 1) * Number(limit);

    const [users, total] = await Promise.all([
      this.userRepo.findPaginated({
        filter,
        skip,
        limit: Number(limit),
        sort: { createdAt: -1 }
      }),
      this.userRepo.countDocuments(filter),
    ]);

    return {
      users: toUserListDTO(users),
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / Number(limit)),
      },
    };
  }

  /**
   * Obtiene un usuario por ID.
   */
  async getUserById(id) {
    const user = await this.userRepo.findById(id);
    if (!user)
      throw new AppError("Usuario no encontrado.", 404, "USER_NOT_FOUND");
    return toUserDTO(user);
  }

  /**
   * Alta de usuario: delega en el único punto de creación (S5).
   *
   * req.body ya viene validado por `validate(createUserSchema)`, incluido el
   * `modoAlta` por defecto y la política de contraseña del modo `password`.
   *
   * @param {object} datos      cuerpo validado
   * @param {{ actorId?: string|null }} [opciones]
   */
  async createUser(datos, { actorId = null } = {}) {
    const { modoAlta, ...resto } = datos;

    const usuario = await this.provisionService.provisionUser({
      datos: resto,
      modoAlta,
      actorId,
    });

    return toUserDTO(usuario);
  }

  /**
   * Actualiza un usuario existente.
   *
   * Un cambio de `role` o de `estado` revoca las sesiones del usuario en la misma
   * operación (S4): sin caché de compuerta, la siguiente petición ya falla.
   *
   * @param {string} id
   * @param {object} data    cuerpo validado (sin `cedula` ni `password`)
   * @param {{ headers?: Headers }} [opciones] cabeceras del admin que ejecuta el cambio
   */
  async updateUser(id, data, { headers } = {}) {
    const user = await this.userRepo.findById(id);
    if (!user)
      throw new AppError("Usuario no encontrado.", 404, "USER_NOT_FOUND");

    const cambiaAcceso =
      (data.role !== undefined && data.role !== user.role) ||
      (data.estado !== undefined && data.estado !== user.estado);

    // La revocación va primero: es preferible una sesión de más que se cierra sin
    // necesidad a un rol o estado nuevo con la sesión anterior todavía viva.
    if (cambiaAcceso) {
      await this.authService.revocarSesionesDeUsuario({ userId: user.id, headers });
    }

    Object.assign(user, data);
    if (data.nombre !== undefined || data.apellido !== undefined) {
      user.name = nombreCompleto(user.nombre, user.apellido);
    }

    await this.userRepo.save(user);

    return toUserDTO(user);
  }

  /**
   * Desactiva un usuario (soft delete).
   * No se permite que un admin se desactive a sí mismo.
   */
  async deleteUser(id, currentUserId, { headers } = {}) {
    if (id === String(currentUserId)) {
      throw new AppError(
        "No puede desactivar su propia cuenta.",
        400,
        "SELF_DEACTIVATION",
      );
    }

    const user = await this.userRepo.findById(id);
    if (!user)
      throw new AppError("Usuario no encontrado.", 404, "USER_NOT_FOUND");

    // Revocación global en la misma operación (S4)
    await this.authService.revocarSesionesDeUsuario({ userId: user.id, headers });

    user.estado = "inactivo";
    await this.userRepo.save(user);

    return toUserDTO(user);
  }

  /**
   * Reset administrativo de contraseña (§3.2, S5, R-29).
   *
   * `temporal`: contraseña aleatoria fuerte devuelta UNA sola vez, sin persistirla en
   * claro, con cambio obligatorio y revocación global en la misma operación.
   * `enlace`: enlace de un solo uso por correo; exige la costura activa (409 si no).
   *
   * @param {string} id
   * @param {{ modo: 'temporal'|'enlace' }} datos
   * @param {{ headers?: Headers, actorId?: string|null }} [opciones]
   * @returns {Promise<{ passwordTemporal?: string }>}
   */
  async resetPassword(id, { modo }, { headers, actorId = null } = {}) {
    const user = await this.userRepo.findById(id);
    if (!user)
      throw new AppError("Usuario no encontrado.", 404, "USER_NOT_FOUND");

    if (modo === "enlace") {
      // `recuperacionHabilitada` exige bandera Y transporte real: con el transporte
      // nulo, `enabled` es true pero nada se envía, y responder 200 sería una mentira.
      if (!this.emailService.recuperacionHabilitada) throw emailNoConfigurado();

      const envio = await this.emailService.sendPasswordReset({
        to: user.email,
        nombre: nombreCompleto(user.nombre, user.apellido),
        actorId,
      });

      // Igual que el alta por invitación: un envío que no salió es un fallo, no un éxito.
      if (envio?.enviado !== true)
        throw new AppError(
          "No se pudo enviar el enlace de restablecimiento.",
          502,
          "EMAIL_SEND_FAILED"
        );

      return {};
    }

    const passwordTemporal = generarPasswordTemporal();

    // Revocación primero: si falla, la contraseña no cambia (fallo cerrado).
    await this.authService.revocarSesionesDeUsuario({ userId: user.id, headers });

    // La política se valida dentro de `definirPassword`, antes de la librería (H-07).
    await this.authService.definirPassword({
      userId: user.id,
      newPassword: passwordTemporal,
      headers,
    });

    // Change obligatorio en el siguiente inicio de sesión (decisión #31)
    await this.userRepo.findByIdAndUpdate(user.id, { debeCambiarPassword: true });

    return { passwordTemporal };
  }

  /**
   * Revoca todas las sesiones de un usuario (S2, S6).
   *
   * La auditoría `SESSION_REVOKE` la emite el middleware de auditoría para esta ruta.
   */
  async revokeSessions(id, { headers } = {}) {
    const user = await this.userRepo.findById(id);
    if (!user)
      throw new AppError("Usuario no encontrado.", 404, "USER_NOT_FOUND");

    await this.authService.revocarSesionesDeUsuario({ userId: user.id, headers });

    return toUserDTO(user);
  }
}

export default UserService;
