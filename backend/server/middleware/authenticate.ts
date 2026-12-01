import type { NextFunction, Request, Response } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import type { SystemRole } from '@prisma/client';
import { isDatabaseConfigured } from '../config/database.js';
import { getAuth } from '../services/authService.js';
import { resolveServerAssignedRole } from '../services/authorizationService.js';
import { getPrisma } from '../services/prisma.js';
import { ensureUserOrganizationAndActivation } from '../services/workspaceService.js';

export interface AuthContext {
  userId: string;
  email: string;
  name: string;
  role: SystemRole;
  organizationId: string | null;
  emailVerified: boolean;
  sessionId: string;
}

export interface AuthedRequest extends Request {
  auth?: AuthContext;
  userId?: string;
}

export async function resolveRequestAuth(req: Request): Promise<{
  status: 'ok' | 'db_unconfigured' | 'unauthenticated' | 'email_not_verified' | 'suspended';
  auth?: AuthContext;
  userEmail?: string;
}> {
  if (!isDatabaseConfigured()) {
    return { status: 'db_unconfigured' };
  }

  try {
    const authApi = getAuth();
    const sessionResult = await authApi.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!sessionResult?.user?.id || !sessionResult?.session?.id) {
      return { status: 'unauthenticated' };
    }

    const prisma = getPrisma();
    const dbUser = await prisma.user.findUnique({
      where: { id: sessionResult.user.id },
    });

    if (!dbUser) {
      return { status: 'unauthenticated' };
    }

    if (dbUser.accountStatus === 'SUSPENDED') {
      return { status: 'suspended', userEmail: dbUser.email };
    }

    if (!dbUser.emailVerified) {
      return { status: 'email_not_verified', userEmail: dbUser.email };
    }

    const effectiveRole = resolveServerAssignedRole(
      dbUser.email,
      dbUser.emailVerified,
      dbUser.role
    );
    let orgId = dbUser.organizationId;

    if (effectiveRole !== dbUser.role || dbUser.accountStatus === 'PENDING_VERIFICATION') {
      await prisma.user.update({
        where: { id: dbUser.id },
        data: {
          role: effectiveRole,
          accountStatus: 'ACTIVE',
        },
      });
    }

    if (!orgId) {
      const org = await ensureUserOrganizationAndActivation(dbUser.id);
      orgId = org?.id || null;
    }

    return {
      status: 'ok',
      auth: {
        userId: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        role: effectiveRole,
        organizationId: orgId,
        emailVerified: true,
        sessionId: sessionResult.session.id,
      },
    };
  } catch {
    return { status: 'unauthenticated' };
  }
}

export async function authenticate(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) {
  const result = await resolveRequestAuth(req);
  if (result.status === 'db_unconfigured') {
    res.status(503).json({
      error:
        'Neon PostgreSQL is not configured yet. Missing required environment variable: DATABASE_URL.',
      code: 'DATABASE_NOT_CONFIGURED',
    });
    return;
  }
  if (result.status === 'suspended') {
    res.status(403).json({
      error: 'Your account has been suspended by an administrator.',
      code: 'ACCOUNT_SUSPENDED',
    });
    return;
  }
  if (result.status === 'email_not_verified') {
    res.status(403).json({
      error: 'Email verification is required before accessing protected CodePilot AI endpoints.',
      code: 'EMAIL_NOT_VERIFIED',
      email: result.userEmail,
    });
    return;
  }
  if (result.status !== 'ok' || !result.auth) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  req.auth = result.auth;
  req.userId = result.auth.userId;
  next();
}
