import { Router } from 'express';
import { authenticate } from '../../shared/middleware/auth.middleware.js';
import { authLimiter } from '../../shared/middleware/security.middleware.js';
import validate from '../../shared/middleware/validate.js';
import { recuperacionAutoservicioDisponible } from '../../shared/email/email.service.js';
import { loginSchema } from './auth.validation.js';

/**
 * Rutas del contrato de autenticación (S2).
 *
 * Solo `capabilities`, `login`, `logout` y `me`. No existe `/auth/refresh` ni se monta
 * el handler nativo de Better Auth, así que `/auth/sign-up/email`, `/auth/refresh` y
 * el resto de endpoints de la librería responden 404.
 *
 * `forgot-password` y `reset-password` solo se montan cuando
 * `recuperacionAutoservicioDisponible` es `true`, que es exactamente el mismo valor
 * que publica `GET /api/auth/capabilities` como `recoveryEnabled` (R-32). Sin
 * transporte real de correo ese valor es `false` y las rutas no existen (404).
 */
const createAuthRoutes = (authController, { recuperacionDisponible = false } = {}) => {
  const router = Router();

  router.get('/capabilities', (req, res, next) => authController.getCapabilities(req, res, next));

  if (recuperacionDisponible) {
    router.post('/forgot-password', authLimiter, (req, res, next) => authController.forgotPassword(req, res, next));
    router.post('/reset-password',  authLimiter, (req, res, next) => authController.resetPassword(req, res, next));
  }

  // validate(loginSchema) valida req.body antes de llegar al controlador.
  // Si falla, lanza ZodError directamente al errorHandler — el servicio nunca lo ve.
  router.post('/login',  authLimiter, validate(loginSchema), (req, res, next) => authController.login(req, res, next));
  router.post('/logout', authenticate, (req, res, next) => authController.logout(req, res, next));
  router.get('/me',      authenticate, (req, res, next) => authController.getMe(req, res, next));

  return router;
};

export default createAuthRoutes;
