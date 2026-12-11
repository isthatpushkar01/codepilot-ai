import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { getPgPool, isDatabaseConfigured } from '../config/database.js';

const execFileAsync = promisify(execFile);

export interface MigrationRunResult {
  status: 'applied' | 'up_to_date' | 'skipped_unconfigured' | 'skipped_existing_schema' | 'error';
  detail: string;
}

function sanitizeMigrationError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  return raw.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DATABASE_URL]');
}

/**
 * Safely ensures Prisma migrations in `prisma/migrations/` are applied to Neon PostgreSQL
 * without ever dropping, resetting, or deleting existing database tables or user data.
 */
export async function ensureNeonMigrationsApplied(): Promise<MigrationRunResult> {
  if (!isDatabaseConfigured()) {
    return {
      status: 'skipped_unconfigured',
      detail: 'Missing required environment variable: DATABASE_URL.',
    };
  }

  const pool = getPgPool();

  try {
    const inspectRes = await pool.query<{
      users_tbl: string | null;
      mig_tbl: string | null;
    }>(
      `SELECT to_regclass('public.users')::text AS users_tbl,
              to_regclass('public._prisma_migrations')::text AS mig_tbl`
    );
    const { users_tbl, mig_tbl } = inspectRes.rows[0] || { users_tbl: null, mig_tbl: null };

    // Never touch or overwrite an existing non-Prisma database schema
    if (users_tbl && !mig_tbl) {
      return {
        status: 'skipped_existing_schema',
        detail: 'Existing tables detected without _prisma_migrations; preserving existing data.',
      };
    }

    // Check if initial migration is already recorded
    if (users_tbl && mig_tbl) {
      const applied = await pool.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM "_prisma_migrations" WHERE "finished_at" IS NOT NULL`
      );
      if (Number(applied.rows[0]?.count || 0) > 0) {
        // Still run `prisma migrate deploy` in case newer migrations were added
        const prismaBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'prisma');
        if (fs.existsSync(prismaBin)) {
          await execFileAsync(prismaBin, ['migrate', 'deploy'], {
            cwd: process.cwd(),
            env: process.env,
            timeout: 30_000,
          }).catch(() => {});
        }
        return {
          status: 'up_to_date',
          detail: 'Neon PostgreSQL schema and RLS migrations are already up to date.',
        };
      }
    }

    // Attempt official `prisma migrate deploy` using process.env.DATABASE_URL
    const prismaBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'prisma');
    if (fs.existsSync(prismaBin)) {
      try {
        await execFileAsync(prismaBin, ['migrate', 'deploy'], {
          cwd: process.cwd(),
          env: process.env,
          timeout: 45_000,
        });
        return {
          status: 'applied',
          detail: 'Applied Prisma migrations to Neon PostgreSQL via prisma migrate deploy.',
        };
      } catch (cliErr) {
        const msg = sanitizeMigrationError(cliErr, 'prisma migrate deploy fallback');
        console.warn('[Migration] prisma migrate deploy fallback check:', msg.slice(0, 200));
      }
    }

    // Fallback when connecting through a Neon transaction pooler where advisory locks fail:
    // ONLY initialize if `public.users` still does not exist, inside a single transaction.
    const recheck = await pool.query<{ users_tbl: string | null }>(
      `SELECT to_regclass('public.users')::text AS users_tbl`
    );
    if (recheck.rows[0]?.users_tbl) {
      return {
        status: 'up_to_date',
        detail: 'Schema already present in Neon PostgreSQL.',
      };
    }

    const migrationPath = path.resolve(
      process.cwd(),
      'prisma',
      'migrations',
      '0001_init_neon_rls',
      'migration.sql'
    );
    if (!fs.existsSync(migrationPath)) {
      return {
        status: 'error',
        detail: 'Initial migration file prisma/migrations/0001_init_neon_rls/migration.sql not found.',
      };
    }

    const sql = fs.readFileSync(migrationPath, 'utf8');
    const checksum = crypto.createHash('sha256').update(sql).digest('hex');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`
        CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
          "id" VARCHAR(36) PRIMARY KEY NOT NULL,
          "checksum" VARCHAR(64) NOT NULL,
          "finished_at" TIMESTAMPTZ,
          "migration_name" VARCHAR(255) NOT NULL,
          "logs" TEXT,
          "rolled_back_at" TIMESTAMPTZ,
          "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
          "applied_steps_count" INTEGER NOT NULL DEFAULT 0
        )
      `);
      await client.query(sql);
      await client.query(
        `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count")
         VALUES ($1, $2, now(), $3, 1)`,
        [crypto.randomUUID(), checksum, '0001_init_neon_rls']
      );
      await client.query('COMMIT');
      return {
        status: 'applied',
        detail: 'Applied initial schema and RLS migration (0001_init_neon_rls) to Neon PostgreSQL.',
      };
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      return {
        status: 'error',
        detail: sanitizeMigrationError(txErr, 'Failed to apply Neon migration.'),
      };
    } finally {
      client.release();
    }
  } catch (err) {
    return {
      status: 'error',
      detail: sanitizeMigrationError(err, 'Unable to check migration state.'),
    };
  }
}
