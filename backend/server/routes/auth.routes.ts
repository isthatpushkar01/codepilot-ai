import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import { checkDatabaseHealth, isDatabaseConfigured } from '../config/database.js';
import { isGeminiApiKeyConfigured, validateStartupEnvironment } from '../config/env.js';
import {
  getAuth,
  resolveFrontendBaseUrl,
  serializeClientUser,
} from '../services/authService.js';
import { getEmailProviderStatus } from '../services/emailService.js';
import { getObjectStorageStatus } from '../storage/objectStorage.js';
import { getPrisma, withRlsTransaction } from '../services/prisma.js';
import { resolveRequestAuth } from '../middleware/authenticate.js';
import { resolveServerAssignedRole } from '../services/authorizationService.js';
import {
  ensureUserOrganizationAndActivation,
  seedStarterWorkspaceIfEmpty,
} from '../services/workspaceService.js';

export const authRouter = express.Router();

function safeAuthError(err: unknown, fallback: string): string {
  if (process.env.NODE_ENV === 'production') {
    return fallback;
  }
  const raw = err instanceof Error ? err.message : fallback;
  return raw.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DATABASE_URL]');
}

function forwardAuthHeaders(fromHeaders: Headers, res: Response) {
  const getSetCookie = (fromHeaders as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof getSetCookie === 'function') {
    const cookies = getSetCookie.call(fromHeaders);
    if (cookies.length > 0) {
      res.setHeader('Set-Cookie', cookies);
    }
  } else {
    const singleCookie = fromHeaders.get('set-cookie');
    if (singleCookie) {
      res.setHeader('Set-Cookie', singleCookie);
    }
  }
  const bearerToken = fromHeaders.get('set-auth-token');
  if (bearerToken) {
    res.setHeader('set-auth-token', bearerToken);
  }
  return bearerToken;
}

authRouter.get('/health', async (_req: Request, res: Response) => {
  const dbHealth = await checkDatabaseHealth();
  const envReport = validateStartupEnvironment();
  res.json({
    ok: true,
    service: 'codepilot-ai',
    database: dbHealth,
    storage: getObjectStorageStatus(),
    emailProvider: getEmailProviderStatus(),
    geminiConfigured: isGeminiApiKeyConfigured(),
    geminiModel: envReport.gemini.model,
    gemini: {
      configured: envReport.gemini.configured,
      model: envReport.gemini.model,
    },
    environment: {
      missingRequired: envReport.missingRequired,
      prismaVersionNote: envReport.prismaVersionNote,
      authSecretConfigured: envReport.auth.secretConfigured,
      frontendUrlConfigured: envReport.cors.frontendUrlConfigured,
    },
    timestamp: new Date().toISOString(),
  });
});

authRouter.get('/health/db', async (_req: Request, res: Response) => {
  const dbHealth = await checkDatabaseHealth();
  res.status(dbHealth.connected ? 200 : 503).json(dbHealth);
});

authRouter.get('/auth/status', async (req: Request, res: Response) => {
  const dbHealth = await checkDatabaseHealth();
  const emailProvider = getEmailProviderStatus();
  const storage = getObjectStorageStatus();

  if (!dbHealth.configured || !dbHealth.connected) {
    res.json({
      authenticated: false,
      pendingVerification: false,
      user: null,
      database: dbHealth,
      emailProvider,
      storage,
    });
    return;
  }

  const resolved = await resolveRequestAuth(req);
  if (resolved.status === 'email_not_verified') {
    res.json({
      authenticated: false,
      pendingVerification: true,
      pendingEmail: resolved.userEmail || null,
      user: null,
      database: dbHealth,
      emailProvider,
      storage,
    });
    return;
  }

  if (resolved.status !== 'ok' || !resolved.auth) {
    res.json({
      authenticated: false,
      pendingVerification: false,
      user: null,
      database: dbHealth,
      emailProvider,
      storage,
    });
    return;
  }

  try {
    const prisma = getPrisma();
    const userRow = await prisma.user.findUnique({
      where: { id: resolved.auth.userId },
      include: { organization: true },
    });

    res.json({
      authenticated: Boolean(userRow),
      pendingVerification: false,
      user: userRow ? serializeClientUser(userRow) : null,
      database: dbHealth,
      emailProvider,
      storage,
    });
  } catch (err) {
    res.status(503).json({
      authenticated: false,
      pendingVerification: false,
      user: null,
      database: dbHealth,
      emailProvider,
      storage,
      error: safeAuthError(err, 'Unable to verify user status.'),
    });
  }
});

authRouter.post('/auth/signup', async (req: Request, res: Response) => {
  if (!isDatabaseConfigured()) {
    res.status(503).json({
      error:
        'Neon PostgreSQL is not configured yet (DATABASE_URL missing). Configure Secrets before registering accounts.',
      code: 'DATABASE_NOT_CONFIGURED',
    });
    return;
  }

  const { name, email, password, organization, role } = req.body || {};
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  if (!password || typeof password !== 'string' || password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  try {
    const authApi = getAuth();
    const baseUrl = resolveFrontendBaseUrl(
      req.headers.origin || `${req.protocol}://${req.get('host') || 'localhost:3000'}`
    );
    const engineeringTitle =
      typeof role === 'string' && role.trim()
        ? role.trim().slice(0, 80)
        : 'Software Engineer';

    const response = await authApi.api.signUpEmail({
      headers: fromNodeHeaders(req.headers),
      asResponse: true,
      body: {
        name: name.trim(),
        email: normalizedEmail,
        password,
        callbackURL: `${baseUrl}/auth/verify-callback`,
      },
    });

    const data = (await response.json().catch(() => ({}))) as {
      user?: { id: string; email: string; name: string; emailVerified?: boolean };
      message?: string;
      code?: string;
    };

    if (!response.ok) {
      res.status(response.status).json({
        error: data.message || 'Account registration failed.',
        code: data.code,
      });
      return;
    }

    if (data.user?.id) {
      const prisma = getPrisma();
      await prisma.user.update({
        where: { id: data.user.id },
        data: { engineeringTitle },
      });
      await ensureUserOrganizationAndActivation(
        data.user.id,
        typeof organization === 'string' && organization.trim() ? organization.trim() : undefined
      );
      const createdUser = await prisma.user.findUnique({ where: { id: data.user.id } });
      if (createdUser) {
        await withRlsTransaction(
          {
            userId: createdUser.id,
            role: createdUser.role,
            organizationId: createdUser.organizationId,
          },
          (tx) =>
            tx.auditLog.create({
              data: {
                ownerId: createdUser.id,
                organizationId: createdUser.organizationId,
                action: 'email_verification_pending',
                actorId: createdUser.id,
                actorName: createdUser.name,
                detail: `Registered account ${createdUser.email}; awaiting email verification.`,
              },
            })
        );
      }
    }

    const emailProvider = getEmailProviderStatus();
    res.status(201).json({
      pendingVerification: true,
      email: normalizedEmail,
      emailProviderConfigured: emailProvider.configured,
      message: emailProvider.configured
        ? `Verification link sent to ${normalizedEmail}. Verify your inbox to activate dashboard access.`
        : `Account created for ${normalizedEmail} in pending verification state. Configure SMTP_* or RESEND_API_KEY in Secrets so verification links can be delivered externally.`,
    });
  } catch (err) {
    res.status(500).json({
      error: safeAuthError(err, 'Unable to register account.'),
    });
  }
});

authRouter.post('/auth/login', async (req: Request, res: Response) => {
  if (!isDatabaseConfigured()) {
    res.status(503).json({
      error:
        'Neon PostgreSQL is not configured yet (DATABASE_URL missing). Configure Secrets before signing in.',
      code: 'DATABASE_NOT_CONFIGURED',
    });
    return;
  }

  const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!normalizedEmail || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  try {
    const prisma = getPrisma();
    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { organization: true },
    });

    if (existing && existing.accountStatus === 'SUSPENDED') {
      res.status(403).json({
        error: 'This account has been suspended by an administrator.',
        code: 'ACCOUNT_SUSPENDED',
      });
      return;
    }

    const authApi = getAuth();
    const baseUrl = resolveFrontendBaseUrl(
      req.headers.origin || `${req.protocol}://${req.get('host') || 'localhost:3000'}`
    );
    const response = await authApi.api.signInEmail({
      headers: fromNodeHeaders(req.headers),
      asResponse: true,
      body: {
        email: normalizedEmail,
        password,
        callbackURL: `${baseUrl}/auth/verify-callback`,
      },
    });

    const data = (await response.json().catch(() => ({}))) as {
      token?: string;
      user?: { id: string };
      message?: string;
      code?: string;
    };

    if (!response.ok) {
      if (
        response.status === 403 ||
        data.code === 'EMAIL_NOT_VERIFIED' ||
        (data.message || '').toLowerCase().includes('verif')
      ) {
        res.status(403).json({
          error:
            'Your email address has not been verified yet. Verify your email link before signing in.',
          code: 'EMAIL_NOT_VERIFIED',
          email: normalizedEmail,
        });
        return;
      }
      res.status(response.status === 401 ? 401 : 400).json({
        error: data.message || 'Invalid email or password.',
      });
      return;
    }

    const headerToken = forwardAuthHeaders(response.headers, res);
    const sessionToken = data.token || headerToken || '';

    const dbUser = data.user?.id
      ? await prisma.user.findUnique({
          where: { id: data.user.id },
          include: { organization: true },
        })
      : await prisma.user.findUnique({
          where: { email: normalizedEmail },
          include: { organization: true },
        });

    if (!dbUser) {
      res.status(401).json({ error: 'Authenticated user record not found.' });
      return;
    }

    const effectiveRole = resolveServerAssignedRole(
      dbUser.email,
      dbUser.emailVerified,
      dbUser.role
    );
    if (effectiveRole !== dbUser.role || dbUser.accountStatus === 'PENDING_VERIFICATION') {
      await prisma.user.update({
        where: { id: dbUser.id },
        data: { role: effectiveRole, accountStatus: 'ACTIVE' },
      });
    }

    await seedStarterWorkspaceIfEmpty(dbUser.id);
    const refreshed = await prisma.user.findUnique({
      where: { id: dbUser.id },
      include: { organization: true },
    });

    res.json({
      token: sessionToken,
      user: refreshed ? serializeClientUser(refreshed) : null,
    });
  } catch (err) {
    res.status(500).json({
      error: safeAuthError(err, 'Unable to reach authentication service.'),
    });
  }
});

authRouter.post('/auth/verify-email', async (req: Request, res: Response) => {
  if (!isDatabaseConfigured()) {
    res.status(503).json({ error: 'Neon PostgreSQL is not configured yet.' });
    return;
  }

  const token = String(req.body?.token || req.query?.token || '').trim();
  if (!token) {
    res.status(400).json({ error: 'Verification token is required.' });
    return;
  }

  try {
    const authApi = getAuth();
    const response = await authApi.api.verifyEmail({
      headers: fromNodeHeaders(req.headers),
      asResponse: true,
      query: { token },
    });

    const data = (await response.json().catch(() => ({}))) as {
      status?: boolean;
      user?: { id: string; email: string };
      message?: string;
      code?: string;
    };

    if (!response.ok) {
      res.status(400).json({
        error: data.message || 'Verification link is invalid or has expired.',
        code: data.code,
      });
      return;
    }

    const prisma = getPrisma();
    const userId = data.user?.id;
    const verifiedUser = userId
      ? await prisma.user.findUnique({ where: { id: userId }, include: { organization: true } })
      : null;

    if (verifiedUser) {
      const assignedRole = resolveServerAssignedRole(
        verifiedUser.email,
        true,
        verifiedUser.role
      );
      await prisma.user.update({
        where: { id: verifiedUser.id },
        data: {
          emailVerified: true,
          accountStatus: 'ACTIVE',
          role: assignedRole,
        },
      });
      await seedStarterWorkspaceIfEmpty(verifiedUser.id);
      const updated = await prisma.user.findUnique({
        where: { id: verifiedUser.id },
        include: { organization: true },
      });
      if (updated) {
        await withRlsTransaction(
          { userId: updated.id, role: updated.role, organizationId: updated.organizationId },
          (tx) =>
            tx.auditLog.create({
              data: {
                ownerId: updated.id,
                organizationId: updated.organizationId,
                action: 'email_verified',
                actorId: updated.id,
                actorName: updated.name,
                detail: `Email verified and workspace activated for ${updated.email} (${updated.role}).`,
              },
            })
        );
      }
    }

    res.json({
      ok: true,
      verified: true,
      message: 'Email verified and account activated. You can now sign in to your workspace.',
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Email verification failed.',
    });
  }
});

authRouter.post('/auth/resend-verification', async (req: Request, res: Response) => {
  if (!isDatabaseConfigured()) {
    res.status(503).json({ error: 'Neon PostgreSQL is not configured yet.' });
    return;
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Provide a valid email address.' });
    return;
  }

  const emailProvider = getEmailProviderStatus();
  if (!emailProvider.configured) {
    res.status(503).json({
      error: emailProvider.message,
      code: 'EMAIL_PROVIDER_NOT_CONFIGURED',
    });
    return;
  }

  try {
    const prisma = getPrisma();
    const rateKey = `${email}::${req.ip || 'ip'}`;
    const now = Date.now();
    const existingLog = await prisma.verificationResendLog.findUnique({ where: { rateKey } });
    const lastSentAt = existingLog ? Number(existingLog.lastSentAt) : 0;
    const timestamps = Array.isArray(existingLog?.timestamps)
      ? (existingLog.timestamps as number[]).filter((t) => now - t < 60 * 60 * 1000)
      : [];

    const cooldownRemainingSec = Math.ceil((lastSentAt + 45_000 - now) / 1000);
    if (cooldownRemainingSec > 0) {
      res.status(429).json({
        allowed: false,
        cooldownRemainingSec,
        error: `Please wait ${cooldownRemainingSec}s before requesting another verification email.`,
      });
      return;
    }

    if (timestamps.length >= 5) {
      res.status(429).json({
        allowed: false,
        cooldownRemainingSec: 300,
        error: 'Hourly verification email limit reached (max 5/hour). Try again later.',
      });
      return;
    }

    const authApi = getAuth();
    const baseUrl = resolveFrontendBaseUrl(
      req.headers.origin || `${req.protocol}://${req.get('host') || 'localhost:3000'}`
    );
    await authApi.api.sendVerificationEmail({
      headers: fromNodeHeaders(req.headers),
      body: {
        email,
        callbackURL: `${baseUrl}/auth/verify-callback`,
      },
    });

    timestamps.push(now);
    await prisma.verificationResendLog.upsert({
      where: { rateKey },
      update: { lastSentAt: BigInt(now), timestamps },
      create: { rateKey, lastSentAt: BigInt(now), timestamps },
    });

    res.json({
      ok: true,
      cooldownSeconds: 45,
      remainingThisHour: Math.max(0, 5 - timestamps.length),
      message: `Verification email sent to ${email}.`,
    });
  } catch (err) {
    res.status(400).json({
      error: safeAuthError(err, 'Unable to dispatch verification email.'),
    });
  }
});

authRouter.post('/auth/forgot-password', async (req: Request, res: Response) => {
  if (!isDatabaseConfigured()) {
    res.status(503).json({ error: 'Neon PostgreSQL is not configured yet.' });
    return;
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }

  const emailProvider = getEmailProviderStatus();
  if (!emailProvider.configured) {
    res.status(503).json({
      error: emailProvider.message,
      code: 'EMAIL_PROVIDER_NOT_CONFIGURED',
    });
    return;
  }

  try {
    const authApi = getAuth();
    const baseUrl = resolveFrontendBaseUrl(
      req.headers.origin || `${req.protocol}://${req.get('host') || 'localhost:3000'}`
    );
    await authApi.api.requestPasswordReset({
      headers: fromNodeHeaders(req.headers),
      body: {
        email,
        redirectTo: `${baseUrl}/auth/reset-password`,
      },
    });

    res.json({
      ok: true,
      smtpConfigured: true,
      message: `If an account exists for ${email}, a password reset link has been sent to your inbox.`,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Password reset request failed.',
    });
  }
});

authRouter.post('/auth/reset-password', async (req: Request, res: Response) => {
  if (!isDatabaseConfigured()) {
    res.status(503).json({ error: 'Neon PostgreSQL is not configured yet.' });
    return;
  }

  const { token, newPassword, revokeOthers } = req.body || {};
  if (!token || typeof token !== 'string' || !token.trim()) {
    res.status(400).json({ error: 'A valid reset token is required.' });
    return;
  }
  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  try {
    const authApi = getAuth();
    const prisma = getPrisma();
    const verification = await prisma.verification.findFirst({
      where: { identifier: { contains: token.trim() } },
    });

    const response = await authApi.api.resetPassword({
      headers: fromNodeHeaders(req.headers),
      asResponse: true,
      body: {
        token: token.trim(),
        newPassword,
      },
    });

    const data = (await response.json().catch(() => ({}))) as { message?: string };
    if (!response.ok) {
      res.status(400).json({ error: data.message || 'Reset token is invalid or expired.' });
      return;
    }

    if (revokeOthers && verification?.value) {
      await prisma.session.deleteMany({
        where: { userId: verification.value },
      });
    }

    const isProd = process.env.NODE_ENV === 'production';
    res.clearCookie('better-auth.session_token', {
      path: '/',
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? 'none' : 'lax',
    });
    res.json({ ok: true, message: 'Password updated cleanly.' });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to reset password.',
    });
  }
});

authRouter.post('/auth/logout', async (req: Request, res: Response) => {
  if (isDatabaseConfigured()) {
    try {
      const authApi = getAuth();
      const response = await authApi.api.signOut({
        headers: fromNodeHeaders(req.headers),
        asResponse: true,
      });
      forwardAuthHeaders(response.headers, res);
    } catch {
      // ignore if session already cleared
    }
  }
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie('better-auth.session_token', {
    path: '/',
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
  });
  res.json({ ok: true });
});

// Mount Better Auth standard protocol routes (/api/auth/get-session, /api/auth/verify-email, etc.)
authRouter.all('/auth/*', async (req: Request, res: Response) => {
  if (!isDatabaseConfigured()) {
    res.status(503).json({
      error: 'Neon PostgreSQL is not configured yet (DATABASE_URL missing).',
      code: 'DATABASE_NOT_CONFIGURED',
    });
    return;
  }
  const handler = toNodeHandler(getAuth());
  return handler(req, res);
});

export function generateOpaqueId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(5).toString('hex')}`;
}
