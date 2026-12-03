import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import connectDB from './infrastructure/database/db.js';
import { connectRedis, disconnectRedis } from './infrastructure/redis/redis.client.js';

// ── Middleware ──
import helmet from 'helmet';
import mongoSanitize from 'express-mongo-sanitize';
import { apiLimiter } from './shared/middleware/security.middleware.js';
import { auditMiddleware } from './container.js';
import errorHandler from './shared/middleware/errorHandler.js';
import AppError from './shared/errors/AppError.js';

// ── Rutas ──
import { authRoutes, userRoutes, dashboardRoutes, auditoriaRoutes, profileRoutes } from './container.js';
import createApiRouter from './routes/index.js';

// ── Configuración ──
const app = express();
if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1); // Confiar en el reverse proxy en producción para express-rate-limit
}

const PORT = process.env.PORT || 5000;

// ══════════════════════════════════════════════════
//  MIDDLEWARE GLOBAL
// ══════════════════════════════════════════════════

app.use(helmet()); // Cabeceras de seguridad HTTP

app.use(cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true, // Permitir cookies
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
    optionsSuccessStatus: 200 // Compatibilidad con navegadores antiguos y móviles
}));

app.use(express.json({ limit: '1mb' }));
// H-04 / R-35: el saneador debe correr DESPUÉS del parser JSON.
// Montado antes, `req.body` todavía está vacío y las claves con operador sobreviven.
app.use(mongoSanitize()); // Prevenir inyecciones NoSQL
app.use(cookieParser());

// Limitar tasa de peticiones en toda la API
app.use('/api', apiLimiter);

// Middleware de auditoría global (POST, PUT, DELETE)
app.use(auditMiddleware);

// ══════════════════════════════════════════════════
//  RUTAS
// ══════════════════════════════════════════════════

app.use('/api', createApiRouter({ authRoutes, userRoutes, dashboardRoutes, auditoriaRoutes, profileRoutes }));

// ── Ruta no encontrada ──
app.use((_req, _res, next) => {
    next(new AppError('Ruta no encontrada.', 404, 'ROUTE_NOT_FOUND'));
});

// ── Manejador de errores centralizado ──
app.use(errorHandler);

// ══════════════════════════════════════════════════
//  INICIAR SERVIDOR
// ══════════════════════════════════════════════════

const startServer = async () => {
    await connectDB();
    await connectRedis(); // Redis es opcional — si falla, el sistema sigue funcionando
    app.listen(PORT, () => {
        console.log(`🚀 Servidor corriendo en puerto ${PORT}`);
        console.log(`📍 Entorno: ${process.env.NODE_ENV || 'development'}`);
    });
};

/**
 * `pnpm start` y `node --watch src/server.js` arrancan el servidor; al importar este
 * módulo (tests con supertest) solo se obtiene la app, sin `listen` ni conexiones.
 */
const esEjecucionDirecta = () => {
    const entrada = process.argv[1];
    if (!entrada) return false;
    return pathToFileURL(entrada).href === import.meta.url;
};

if (esEjecucionDirecta()) {
    startServer();

    // ══════════════════════════════════════════════════
    //  GRACEFUL SHUTDOWN
    // ══════════════════════════════════════════════════

    const shutdown = async (signal) => {
        console.log(`\n🛑 [${signal}] Cerrando servidor...`);
        await disconnectRedis();
        process.exit(0);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT',  () => shutdown('SIGINT'));
}

export { startServer };
export default app;
