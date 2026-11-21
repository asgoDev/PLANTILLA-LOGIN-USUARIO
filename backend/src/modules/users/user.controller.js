import { successResponse, paginatedResponse } from "../../shared/dtos/response.dto.js";
import { cabecerasDePeticion } from "../auth/better-auth.js";

/**
 * Controlador administrativo de usuarios (S2, S5).
 *
 * Los endpoints que actúan sobre credenciales o sesiones reenvían las cabeceras de
 * la petición: `auth.api` exige la sesión del admin en las llamadas de
 * administración (H-06).
 */
class UserController {
  constructor({ userService }) {
    this.userService = userService;
  }

  /**
   * GET /api/users
   */
  async getUsers(req, res, next) {
    try {
      const result = await this.userService.getUsers(req.validatedQuery);
      res.json(paginatedResponse(result.users, result.pagination));
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/users/:id
   */
  async getUserById(req, res, next) {
    try {
      const user = await this.userService.getUserById(req.params.id);
      res.json(successResponse(user));
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/users
   */
  async createUser(req, res, next) {
    try {
      const user = await this.userService.createUser(req.body, { actorId: req.user?.id ?? null });
      res.status(201).json(successResponse(user, "Usuario creado exitosamente"));
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /api/users/:id
   */
  async updateUser(req, res, next) {
    try {
      const user = await this.userService.updateUser(req.params.id, req.body, {
        headers: cabecerasDePeticion(req),
      });
      res.json(successResponse(user, "Usuario actualizado exitosamente"));
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /api/users/:id
   */
  async deleteUser(req, res, next) {
    try {
      const user = await this.userService.deleteUser(req.params.id, req.user.id, {
        headers: cabecerasDePeticion(req),
      });
      res.json(successResponse(user, "Usuario desactivado exitosamente"));
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/users/:id/reset-password
   *
   * La contraseña temporal viaja una sola vez en la respuesta; nunca a logs ni a
   * la auditoría (el cuerpo auditado solo contiene `modo`).
   */
  async resetPassword(req, res, next) {
    try {
      const resultado = await this.userService.resetPassword(req.params.id, req.body, {
        headers: cabecerasDePeticion(req),
        actorId: req.user?.id ?? null,
      });

      const mensaje = resultado.passwordTemporal
        ? "Contraseña temporal generada. Debe cambiarla en el próximo inicio de sesión."
        : "Enlace de restablecimiento enviado.";

      res.json(successResponse(resultado, mensaje));
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/users/:id/revoke-sessions
   */
  async revokeSessions(req, res, next) {
    try {
      await this.userService.revokeSessions(req.params.id, {
        headers: cabecerasDePeticion(req),
      });
      res.json(successResponse(null, "Sesiones revocadas exitosamente"));
    } catch (error) {
      next(error);
    }
  }
}

export default UserController;
