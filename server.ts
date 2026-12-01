import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import path from 'path';
import { createServer as createViteServer } from 'vite';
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
  const nginxPort = Number(process.env.NGINX_PORT || 0);
  if (process.env.NODE_ENV !== 'production') {
    if (envPort > 0 && envPort !== nginxPort) return envPort;
    return Number(process.env.DEFAULT_APP_PORT || 3000);
  }
  return envPort > 0 ? envPort : 3000;
}

async function startServer() {
  const envReport = validateStartupEnvironment();
  logStartupEnvironmentReport(envReport);

  const app = express();
  const PORT = resolveServerPort();

  app.set('trust proxy', 1);

  // Body parsing for JSON API routes & form fields (files handled via multer memoryStorage up to 25MB)
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  // Rate limiting on auth endpoints
  const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const forwarded = req.headers['x-forwarded-for'];
      const rawIp =
        typeof forwarded === 'string'
          ? forwarded.split(',')[0].trim()
          : req.ip || '127.0.0.1';
      return ipKeyGenerator(rawIp);
    },
    message: { error: 'Too many authentication requests. Please wait a moment and try again.' },
  });
  app.use('/api/auth', authLimiter);

  // Mount user profile/preference routes BEFORE authRouter so /api/auth/profile and
  // /api/auth/preferences match before authRouter's /auth/* Better Auth catch-all.
  app.use('/api', usersRouter);
  app.use('/api', authRouter);
  app.use('/api', adminRouter);
  app.use('/api', repositoriesRouter);
  app.use('/api', studioRouter);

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
        typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: number }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      const message = err instanceof Error ? err.message : 'Internal server error.';
      res.status(status).json({ error: message });
      return;
    }
    next(err);
  });

  // Vite dev middleware vs built SPA serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`CodePilot AI server listening on http://0.0.0.0:${PORT}`);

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
  console.error('Failed to start CodePilot AI server:', err);
  process.exit(1);
});
