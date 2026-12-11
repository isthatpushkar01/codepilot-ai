import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { corsMiddleware } from './server/config/cors.js';
import { closeDatabasePool, isDatabaseConfigured } from './server/config/database.js';
import { logStartupEnvironmentReport, validateStartupEnvironment } from './server/config/env.js';
import { adminRouter } from './server/routes/admin.routes.js';
import { authRouter } from './server/routes/auth.routes.js';
import { repositoriesRouter } from './server/routes/repositories.routes.js';
import { studioRouter } from './server/routes/studio.routes.js';
import { usersRouter } from './server/routes/users.routes.js';
import { migrateLegacyJsonStoreToNeon } from './server/services/legacyMigrationService.js';
import { ensureNeonMigrationsApplied } from './server/services/migrationService.js';
import { disconnectPrisma } from './server/services/prisma.js';

function resolveServerPort(): number {
  const portFlagIndex = process.argv.indexOf('--port');
  if (portFlagIndex !== -1 && process.argv[portFlagIndex + 1]) {
    const cliPort = Number(process.argv[portFlagIndex + 1]);
    if (Number.isInteger(cliPort) && cliPort > 0) return cliPort;
  }
  const envPort = Number(process.env.PORT || 0);
  if (envPort > 0) return envPort;
  return process.env.NODE_ENV === 'production' ? 3000 : 3001;
}

async function startServer() {
  const envReport = validateStartupEnvironment();
  logStartupEnvironmentReport(envReport);

  const app = express();
  const PORT = resolveServerPort();

  app.set('trust proxy', 1);

  // Origin-allowlisted CORS & preflight handling before API routes
  app.use('/api', corsMiddleware);

  // Body parsing for JSON API routes & form fields (files handled via multer memoryStorage up to 25MB)
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  // Rate limiting on auth and AI endpoints
  const resolveIpKey = (req: Request) => {
    const forwarded = req.headers['x-forwarded-for'];
    const rawIp =
      typeof forwarded === 'string'
        ? forwarded.split(',')[0].trim()
        : req.ip || '127.0.0.1';
    return ipKeyGenerator(rawIp);
  };

  const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: resolveIpKey,
    message: { error: 'Too many authentication requests. Please wait a moment and try again.' },
  });
  app.use('/api/auth', authLimiter);

  const aiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: resolveIpKey,
    message: { error: 'AI rate limit exceeded. Please wait a moment before sending another Gemini request.' },
  });
  app.use('/api/ai', aiLimiter);
  app.use('/api/editor/ai-action', aiLimiter);
  app.use('/api/assistant', aiLimiter);
  app.use('/api/agents/run', aiLimiter);
  app.use('/api/refactor', aiLimiter);

  // Mount user profile/preference routes BEFORE authRouter so /api/auth/profile and
  // /api/auth/preferences match before authRouter's /auth/* Better Auth catch-all.
  app.use('/api', usersRouter);
  app.use('/api', authRouter);
  app.use('/api', adminRouter);
  app.use('/api', repositoriesRouter);
  app.use('/api', studioRouter);

  // Root API status endpoint (frontend runs independently as a Render Static Site)
  app.get('/', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'codepilot-ai-api',
      health: '/api/health',
      dbHealth: '/api/health/db',
    });
  });

  // Explicit 404 for unknown API paths
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler for multer / JSON / async route failures
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      return next(err);
    }
    if (req.path.startsWith('/api')) {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: number }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      const isProd = process.env.NODE_ENV === 'production';
      const rawMessage = err instanceof Error ? err.message : 'Internal server error.';
      const message = isProd && status >= 500 ? 'Internal server error.' : rawMessage;
      res.status(status).json({ error: message });
      return;
    }
    next(err);
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`CodePilot AI backend API listening on http://0.0.0.0:${PORT}`);

    // Run non-destructive Neon schema migration check & legacy JSON import if DATABASE_URL is configured
    if (isDatabaseConfigured()) {
      void (async () => {
        const mig = await ensureNeonMigrationsApplied();
        console.log(`[Neon DB] ${mig.status}: ${mig.detail}`);
        if (mig.status === 'applied' || mig.status === 'up_to_date') {
          const result = await migrateLegacyJsonStoreToNeon();
          if (result.migratedUsers > 0 || result.migratedRepos > 0) {
            console.log(
              `[Migration] Migrated ${result.migratedUsers} user(s) and ${result.migratedRepos} local/zip/sample repo(s) into Neon PostgreSQL.`
            );
          }
        }
      })().catch((err) => {
        console.warn(
          '[Neon DB] Startup initialization notice:',
          err instanceof Error ? err.message : err
        );
      });
    }
  });

  const shutdown = async () => {
    server.close(async () => {
      await disconnectPrisma().catch(() => {});
      await closeDatabasePool().catch(() => {});
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

startServer().catch((err) => {
  console.error('Failed to start CodePilot AI backend server:', err);
  process.exit(1);
});
