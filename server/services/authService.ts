import crypto from 'crypto';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { bearer } from 'better-auth/plugins';
import type { SystemRole, User } from '@prisma/client';
import { getPrisma } from './prisma.js';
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
  const configured =
    (process.env.BETTER_AUTH_URL || '').trim() ||
    (process.env.APP_URL || '').trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  if (fallbackOrigin && /^https?:\/\//i.test(fallbackOrigin)) {
    return fallbackOrigin.replace(/\/+$/, '');
  }
  return `http://localhost:${process.env.PORT || 3000}`;
}

export function getTrustedOrigins(): string[] {
  const origins = new Set<string>([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'https://ais-dev-suxef2l2pu4mni5ceqtfyw-882415848569.asia-southeast1.run.app',
    'https://ais-pre-suxef2l2pu4mni5ceqtfyw-882415848569.asia-southeast1.run.app',
  ]);
  for (const val of [process.env.APP_URL, process.env.BETTER_AUTH_URL]) {
    if (val && /^https?:\/\//i.test(val.trim())) {
      origins.add(val.trim().replace(/\/+$/, ''));
    }
  }
  return Array.from(origins);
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
          const base = resolveBetterAuthBaseUrl();
          const parsed = new URL(url, base);
          const token = parsed.searchParams.get('token') || '';
          const resetUrl = `${base}/auth/reset-password?token=${encodeURIComponent(token)}`;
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
          const base = resolveBetterAuthBaseUrl();
          const parsed = new URL(url, base);
          const token = parsed.searchParams.get('token') || '';
          const callbackUrl = `${base}/auth/verify-callback?token=${encodeURIComponent(token)}`;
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
