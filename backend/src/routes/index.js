import { Router } from 'express';
import mongoose from 'mongoose';
import { getRedisClient } from '../infrastructure/redis/redis.client.js';
import createV1Routes from './v1/index.js';

const checkDependency = async (check) => {
    let timeoutId;

    try {
        const isAvailable = await Promise.race([
            check(),
            new Promise((resolve) => {
                timeoutId = setTimeout(() => resolve(false), 2000);
            }),
        ]);
        return isAvailable ? 'up' : 'down';
    } catch {
        return 'down';
    } finally {
        clearTimeout(timeoutId);
    }
};

/**
 * Router padre de la API.
 * Centraliza el montaje de todas las versiones.
 * Recibe las rutas ya instanciadas desde container.js.
 *
 * Enfoque híbrido:
 *   /api/health        → health check operacional (sin versionar)
 *   /api/v1/...        → rutas explícitas de v1
 *   /api/auth/...      → alias "latest" (apunta a v1, misma instancia en memoria)
 *   /api/v2/...        → (futuro)
 *
 * El frontend puede usar las rutas sin versión (/api/auth/login).
 * Para cambiar la versión activa, solo se modifica el alias aquí.
 */
const createApiRouter = ({ authRoutes, userRoutes, dashboardRoutes, auditoriaRoutes, profileRoutes }) => {
    const router = Router();

    // ── Health check (operacional, fuera del contrato versionado) ──
    router.get('/health', async (_req, res) => {
        const redisConfigured = Boolean(process.env.REDIS_URL);
        const [mongodb, redis] = await Promise.all([
            checkDependency(async () => {
                if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return false;
                await mongoose.connection.db.admin().ping();
                return true;
            }),
            redisConfigured
                ? checkDependency(async () => {
                    const client = getRedisClient();
                    if (!client) return false;
                    return (await client.ping()) === 'PONG';
                })
                : Promise.resolve('disabled'),
        ]);

        const mongoUnavailable = mongodb !== 'up';
        const redisUnavailable = redis === 'down';
        const status = mongoUnavailable ? 'error' : redisUnavailable ? 'degraded' : 'ok';

        res.status(mongoUnavailable ? 503 : 200).json({
            status,
            timestamp: new Date().toISOString(),
            checks: { mongodb, redis },
        });
    });

    // ── Versiones explícitas ──
    const v1Router = createV1Routes({ authRoutes, userRoutes, dashboardRoutes, auditoriaRoutes, profileRoutes });
    router.use('/v1', v1Router);

    // ── Alias "latest" (misma instancia, cero overhead) ──
    router.use('/', v1Router);

    // ── v2 (futuro) ──
    // router.use('/v2', createV2Routes({ ... }));

    return router;
};

export default createApiRouter;
