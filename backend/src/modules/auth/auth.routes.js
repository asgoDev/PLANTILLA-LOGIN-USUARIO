import { Router } from 'express';
import { authenticate } from '../../shared/middleware/auth.middleware.js';
import { authLimiter } from '../../shared/middleware/security.middleware.js';
import validate from '../../shared/middleware/validate.js';
import { loginSchema } from './auth.validation.js';

/**
 * Rutas del contrato de autenticación (S2).
 *
 * Solo `login`, `logout` y `me`. No existe `/auth/refresh` ni se monta el handler
 * nativo de Better Auth, así que `/auth/sign-up/email`, `/auth/refresh` y el resto
 * de endpoints de la librería responden 404.
 */
const createAuthRoutes = (authController) => {
  const router = Router();

  // validate(loginSchema) valida req.body antes de llegar al controlador.
  // Si falla, lanza ZodError directamente al errorHandler — el servicio nunca lo ve.
  router.post('/login',  authLimiter, validate(loginSchema), (req, res, next) => authController.login(req, res, next));
  router.post('/logout', authenticate, (req, res, next) => authController.logout(req, res, next));
  router.get('/me',      authenticate, (req, res, next) => authController.getMe(req, res, next));

  return router;
};

export default createAuthRoutes;
