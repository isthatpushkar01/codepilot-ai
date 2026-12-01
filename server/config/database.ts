import { Pool } from 'pg';

export interface DatabaseHealthStatus {
  ok: boolean;
  configured: boolean;
  connected: boolean;
  select1Ok: boolean;
  provider: 'neon-postgresql';
  missingEnv: string[];
  pooledUrlConfigured: boolean;
  directUrlConfigured: boolean;
  latencyMs?: number;
  postgresVersion?: string;
  rlsVerified?: boolean;
  message?: string;
  error?: string;
}

let sharedPool: Pool | null = null;

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Unable to connect to Neon PostgreSQL.';
  return raw.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DATABASE_URL]');
}

export function getRuntimeDatabaseUrl(): string {
  return (process.env.DATABASE_URL || '').trim();
}

export function isDatabaseConfigured(): boolean {
  const url = getRuntimeDatabaseUrl();
  return /^postgres(ql)?:\/\//i.test(url);
}

export function getPgPool(): Pool {
  if (!isDatabaseConfigured()) {
    throw new Error(
      'Missing required environment variable: DATABASE_URL. Configure Neon PostgreSQL DATABASE_URL in Settings -> Secrets.'
    );
  }
  if (!sharedPool) {
    const connectionString = getRuntimeDatabaseUrl();
    const isLocal =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    sharedPool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });
    sharedPool.on('error', (err) => {
      console.error('Neon PostgreSQL pool error:', sanitizeErrorMessage(err));
    });
  }
  return sharedPool;
}

export async function checkDatabaseHealth(): Promise<DatabaseHealthStatus> {
  const rawDbUrl = getRuntimeDatabaseUrl();
  const pooledUrlConfigured = isDatabaseConfigured();
  const missingEnv: string[] = [];

  if (!rawDbUrl) {
    missingEnv.push('DATABASE_URL');
  }

  if (!pooledUrlConfigured) {
    const msg = rawDbUrl
      ? 'DATABASE_URL is present but does not appear to be a valid PostgreSQL connection URI.'
      : 'Missing required environment variable: DATABASE_URL. Configure it in Settings -> Secrets.';
    return {
      ok: false,
      configured: false,
      connected: false,
      select1Ok: false,
      provider: 'neon-postgresql',
      missingEnv,
      pooledUrlConfigured: false,
      directUrlConfigured: false,
      message: msg,
      error: msg,
    };
  }

  const t0 = performance.now();
  try {
    const pool = getPgPool();
    const selectRes = await pool.query<{ ok: number }>('SELECT 1 AS ok');
    const select1Ok = Number(selectRes.rows[0]?.ok) === 1;

    let postgresVersion = 'PostgreSQL';
    let rlsVerified = false;
    try {
      const metaRes = await pool.query<{ version: string; rls_count: string }>(
        `SELECT version() AS version,
                (SELECT COUNT(*)::text FROM pg_policies WHERE schemaname = 'public') AS rls_count`
      );
      const row = metaRes.rows[0];
      if (row?.version) {
        postgresVersion = row.version.split(' ').slice(0, 2).join(' ');
      }
      rlsVerified = Number(row?.rls_count || 0) > 0;
    } catch {
      // Metadata check is non-fatal if SELECT 1 succeeded
    }

    const latencyMs = Math.round(performance.now() - t0);
    return {
      ok: select1Ok,
      configured: true,
      connected: select1Ok,
      select1Ok,
      provider: 'neon-postgresql',
      missingEnv,
      pooledUrlConfigured: true,
      directUrlConfigured: Boolean((process.env.DIRECT_URL || '').trim()),
      latencyMs,
      postgresVersion,
      rlsVerified,
      message: select1Ok
        ? `Connected to Neon (${postgresVersion}, ${latencyMs}ms${rlsVerified ? ', RLS active' : ''}).`
        : 'Neon PostgreSQL SELECT 1 verification failed.',
    };
  } catch (err) {
    const sanitized = sanitizeErrorMessage(err);
    return {
      ok: false,
      configured: true,
      connected: false,
      select1Ok: false,
      provider: 'neon-postgresql',
      missingEnv,
      pooledUrlConfigured: true,
      directUrlConfigured: Boolean((process.env.DIRECT_URL || '').trim()),
      latencyMs: Math.round(performance.now() - t0),
      message: sanitized,
      error: sanitized,
    };
  }
}

export async function closeDatabasePool(): Promise<void> {
  if (sharedPool) {
    const closing = sharedPool;
    sharedPool = null;
    await closing.end().catch(() => {});
  }
}
