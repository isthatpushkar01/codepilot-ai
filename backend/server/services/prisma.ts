import { Prisma, PrismaClient, type SystemRole } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { getPgPool, isDatabaseConfigured } from '../config/database.js';

export interface RlsContext {
  userId: string;
  role: SystemRole | string;
  organizationId?: string | null;
}

let prismaSingleton: PrismaClient | null = null;

export function getPrisma(): PrismaClient {
  if (!isDatabaseConfigured()) {
    throw new Error(
      'Neon PostgreSQL is not configured (DATABASE_URL missing). Configure Secrets before performing database operations.'
    );
  }
  if (!prismaSingleton) {
    const adapter = new PrismaPg(getPgPool());
    prismaSingleton = new PrismaClient({ adapter });
  }
  return prismaSingleton;
}

/**
 * Executes Prisma operations inside a transaction with transaction-local
 * PostgreSQL Row-Level Security (RLS) session variables (`SET LOCAL` via `set_config(..., true)`).
 * Safe on Neon pooled connections (PgBouncer transaction pooling).
 */
export async function withRlsTransaction<T>(
  ctx: RlsContext,
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      SELECT
        set_config('app.current_user_id', ${ctx.userId}, true),
        set_config('app.current_user_role', ${String(ctx.role)}, true),
        set_config('app.current_org_id', ${ctx.organizationId || ''}, true)
    `;
    return fn(tx);
  });
}

export async function disconnectPrisma(): Promise<void> {
  if (prismaSingleton) {
    const client = prismaSingleton;
    prismaSingleton = null;
    await client.$disconnect().catch(() => {});
  }
}
