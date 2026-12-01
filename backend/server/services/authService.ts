import crypto from 'crypto';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { bearer } from 'better-auth/plugins';
import type { SystemRole, User } from '@prisma/client';
import { getPrisma } from './prisma.js';
import { getAllowedOrigins } from '../config/cors.js';
import { isDatabaseConfigured } from '../config/database.js';
import {
  sendPasswordResetLinkEmail,
  sendVerificationLinkEmail,
} from './emailService.js';
import {
  getRolePermissionList,
  mapRoleForClient,
  resolveServerAssignedRole,
} from './authorizationService.js';

let authInstance: ReturnType<typeof createBetterAuthInstance> | null = null;
let ephemeralDevSecret: string | null = null;

function resolveBetterAuthSecret(): string {
  const envSecret = (process.env.BETTER_AUTH_SECRET || '').trim();
  if (envSecret.length >= 16) return envSecret;
  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralDevSecret;
}

export function resolveBetterAuthBaseUrl(fallbackOrigin?: string): string {
  const candidates = [
    process.env.BETTER_AUTH_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.APP_URL,
  ];
  for (const val of candidates) {
    const trimmed = (val || '').trim();
    if (trimmed && trimmed !== 'MY_APP_URL' && /^https?:\/\//i.test(trimmed)) {
      return trimmed.replace(/\/+$/, '');
    }
  }
  if (fallbackOrigin && /^https?:\/\//i.test(fallbackOrigin)) {
    return fallbackOrigin.replace(/\/+$/, '');
  }
  return `http://localhost:${process.env.PORT || 3000}`;
}

export function resolveFrontendBaseUrl(fallbackOrigin?: string): string {
  const candidates = [
    process.env.FRONTEND_URL,
    process.env.APP_URL,
    process.env.BETTER_AUTH_URL,
    process.env.RENDER_EXTERNAL_URL,
  ];
  for (const val of candidates) {
    const trimmed = (val || '').trim();
    if (trimmed && trimmed !== 'MY_APP_URL' && /^https?:\/\//i.test(trimmed)) {
      return trimmed.replace(/\/+$/, '');
    }
  }
  if (fallbackOrigin && /^https?:\/\//i.test(fallbackOrigin)) {
    return fallbackOrigin.replace(/\/+$/, '');
  }
  return `http://localhost:${process.env.PORT || 3000}`;
}

export function getTrustedOrigins(): string[] {
  return getAllowedOrigins();
}

function createBetterAuthInstance() {
  const prisma = getPrisma();
  const isProd = process.env.NODE_ENV === 'production';

  return betterAuth({
      appName: 'CodePilot AI',
      baseURL: resolveBetterAuthBaseUrl(),
      basePath: '/api/auth',
      secret: resolveBetterAuthSecret(),
      trustedOrigins: getTrustedOrigins(),
      database: prismaAdapter(prisma, {
        provider: 'postgresql',
      }),
      plugins: [bearer()],
      emailAndPassword: {
        enabled: true,
        requireEmailVerification: true,
        minPasswordLength: 8,
        async sendResetPassword({ user, url }) {
          const authBase = resolveBetterAuthBaseUrl();
          const frontendBase = resolveFrontendBaseUrl();
          const parsed = new URL(url, authBase);
          const token = parsed.searchParams.get('token') || '';
          const resetUrl = `${frontendBase}/auth/reset-password?token=${encodeURIComponent(token)}`;
          const delivery = await sendPasswordResetLinkEmail({
            to: user.email,
            name: user.name || 'Developer',
            resetUrl,
          });
          if (!delivery.sent) {
            console.warn(
              `[BetterAuth] Password reset email for ${user.email} was NOT dispatched: ${delivery.error}`
            );
          }
        },
      },
      emailVerification: {
        sendOnSignUp: true,
        sendOnSignIn: true,
        autoSignInAfterVerification: false,
        expiresIn: 3600,
        async sendVerificationEmail({ user, url }) {
          const authBase = resolveBetterAuthBaseUrl();
          const frontendBase = resolveFrontendBaseUrl();
          const parsed = new URL(url, authBase);
          const token = parsed.searchParams.get('token') || '';
          const callbackUrl = `${frontendBase}/auth/verify-callback?token=${encodeURIComponent(token)}`;
          const delivery = await sendVerificationLinkEmail({
            to: user.email,
            name: user.name || 'Developer',
            verificationUrl: callbackUrl,
          });
          if (!delivery.sent) {
            console.warn(
              `[BetterAuth] Verification email for ${user.email} was NOT dispatched: ${delivery.error}`
            );
          }
        },
      },
      session: {
        expiresIn: 60 * 60 * 24 * 7,
        updateAge: 60 * 60 * 24,
        cookieCache: {
          enabled: false,
        },
      },
      user: {
        additionalFields: {
          role: {
            type: 'string',
            required: false,
            defaultValue: 'DEVELOPER',
            input: false,
          },
          engineeringTitle: {
            type: 'string',
            required: false,
            defaultValue: 'Software Engineer',
            input: true,
          },
          plan: {
            type: 'string',
            required: false,
            defaultValue: 'Pro',
            input: false,
          },
          organizationId: {
            type: 'string',
            required: false,
            input: false,
          },
          stackTags: {
            type: 'string[]',
            required: false,
            defaultValue: ['TypeScript', 'Python'],
            input: true,
          },
          accountStatus: {
            type: 'string',
            required: false,
            defaultValue: 'PENDING_VERIFICATION',
            input: false,
          },
        },
      },
      advanced: {
        useSecureCookies: isProd,
        defaultCookieAttributes: {
          httpOnly: true,
          sameSite: isProd ? 'none' : 'lax',
          secure: isProd,
          path: '/',
        },
      },
    });
}

export function getAuth() {
  if (!isDatabaseConfigured()) {
    throw new Error(
      'Neon PostgreSQL is not configured yet (DATABASE_URL missing). Configure Secrets first.'
    );
  }
  if (!authInstance) {
    authInstance = createBetterAuthInstance();
  }
  return authInstance;
}

export function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function serializeClientUser(
  user: User & { organization?: { id: string; name: string; slug: string; plan: string } | null }
) {
  const effectiveRole: SystemRole = resolveServerAssignedRole(
    user.email,
    user.emailVerified,
    user.role
  );
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.engineeringTitle || 'Software Engineer',
    systemRole: effectiveRole,
    permissions: getRolePermissionList(effectiveRole),
    roleFlags: mapRoleForClient(effectiveRole),
    emailVerified: Boolean(user.emailVerified),
    accountStatus: user.accountStatus,
    organization: user.organization?.slug || 'workspace',
    organizationId: user.organizationId || null,
    organizationName: user.organization?.name || 'Personal Workspace',
    plan: (user.plan as 'Pro' | 'Enterprise' | 'Starter') || 'Pro',
    stackTags: Array.isArray(user.stackTags) ? user.stackTags : ['TypeScript', 'Python'],
    avatarInitials: computeInitials(user.name),
    authProvider: 'better-auth' as const,
  };
}
