// ── Repositorios (implementación Mongoose) ──
import UserRepository from './modules/users/user.repository.js';
import AuditoriaRepository from './modules/auditoria/auditoria.repository.js';

// ── Autenticación (Better Auth, sesión por cookie) ──
import { getAuth } from './modules/auth/better-auth.js';

// ── Providers ──
import createDashboardProviders from './modules/dashboard/providers/index.js';

// ── Services ──
import AuthService from './modules/auth/auth.service.js';
import UserService from './modules/users/user.service.js';
import ProvisionService from './modules/users/user.provision.service.js';
import AuditoriaService from './modules/auditoria/auditoria.service.js';
import DashboardService from './modules/dashboard/dashboard.service.js';
import ProfileService from './modules/profile/profile.service.js';

// ── Costura de correo (sin proveedor externo, decisión #32) ──
import EmailService, { recuperacionAutoservicioDisponible } from './shared/email/email.service.js';
import NullEmailTransport from './shared/email/null.email-transport.js';

// ── Controllers ──
import AuthController from './modules/auth/auth.controller.js';
import UserController from './modules/users/user.controller.js';
import AuditoriaController from './modules/auditoria/auditoria.controller.js';
import DashboardController from './modules/dashboard/dashboard.controller.js';
import ProfileController from './modules/profile/profile.controller.js';

// ── Routes (factories) ──
import createAuthRoutes from './modules/auth/auth.routes.js';
import createUserRoutes from './modules/users/user.routes.js';
import createAuditoriaRoutes from './modules/auditoria/auditoria.routes.js';
import createDashboardRoutes from './modules/dashboard/dashboard.routes.js';
import createProfileRoutes from './modules/profile/profile.routes.js';

// ── Middleware ──
import createAuditMiddleware from './shared/middleware/audit.middleware.js';

// ═══════════════════════════════════════════
//  COMPOSICIÓN
// ═══════════════════════════════════════════

// 0. Sin cache transversal: la compuerta de autorización no se cachea (§4) y Redis
//    queda solo para el store de rate limiting y para GET /api/health.

// 1. Repositorios
const userRepository = new UserRepository();
const auditoriaRepository = new AuditoriaRepository();

// 1b. `AUTH_EMAIL_ENABLED` se resuelve AQUÍ y en ningún otro lugar: las capacidades
//     públicas y las guardas 409 derivan del mismo valor (R-32). Sin variable, apagado.
const emailEnabled = String(process.env.AUTH_EMAIL_ENABLED ?? '').toLowerCase() === 'true';
const emailService = new EmailService({
  transport: new NullEmailTransport(),
  emailEnabled,
});

// 2. Providers (estrategia por rol)
const dashboardProviders = createDashboardProviders({ userRepository, auditoriaRepository });

// 3. Services
const authService = new AuthService({ getAuth });
const dashboardService = new DashboardService({ providersByRole: dashboardProviders });
const auditoriaService = new AuditoriaService({ auditoriaRepository });
const provisionService = new ProvisionService({ getAuth, userRepository, emailService });
const userService = new UserService({ userRepository, authService, provisionService, emailService });
const profileService = new ProfileService({ userRepository, authService });

// 3. Controllers (reciben services)
const authController = new AuthController({ authService, emailService });
const userController = new UserController({ userService });
const auditoriaController = new AuditoriaController({ auditoriaService });
const dashboardController = new DashboardController({ dashboardService });
const profileController = new ProfileController({ profileService });

// 4. Routes (reciben controllers)
//    `recuperacionDisponible` sale de la misma función que publica la capacidad, de
//    modo que el montaje de forgot/reset y `recoveryEnabled` no divergen (R-32).
const recuperacionDisponible = recuperacionAutoservicioDisponible(emailService, authController);
const authRoutes = createAuthRoutes(authController, { recuperacionDisponible });
const userRoutes = createUserRoutes(userController);
const auditoriaRoutes = createAuditoriaRoutes(auditoriaController);
const dashboardRoutes = createDashboardRoutes(dashboardController);
const profileRoutes = createProfileRoutes(profileController);

// 5. Middleware inyectado
const auditMiddleware = createAuditMiddleware(auditoriaService);

export {
  authRoutes,
  userRoutes,
  auditoriaRoutes,
  dashboardRoutes,
  profileRoutes,
  auditMiddleware,
  userRepository,
  authService,
  userService,
  provisionService,
  profileService,
  auditoriaService,
  dashboardService,
  emailService,
};

