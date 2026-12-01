import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiUrl } from '../lib/apiClient';

export type SystemRole =
  | 'PLATFORM_ADMIN'
  | 'ORG_ADMIN'
  | 'DEVELOPER'
  | 'REVIEWER'
  | 'VIEWER';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
  systemRole: SystemRole;
  permissions: string[];
  emailVerified: boolean;
  accountStatus: 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED';
  organization: string;
  organizationId: string | null;
  organizationName: string;
  plan: 'Pro' | 'Enterprise' | 'Starter';
  stackTags: string[];
  avatarInitials: string;
  authProvider: 'better-auth';
}

export interface DatabaseStatus {
  configured: boolean;
  connected: boolean;
  pooled: boolean;
  directUrlConfigured: boolean;
  sslMode: string;
  latencyMs?: number;
  message: string;
}

export interface EmailProviderStatus {
  configured: boolean;
  provider: 'resend' | 'smtp' | 'unconfigured';
  message: string;
}

export interface StorageStatus {
  permanentStorageConfigured: boolean;
  provider: 's3_compatible' | 'local_server';
  bucket: string;
  message: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  pendingVerificationEmail: string | null;
  databaseStatus: DatabaseStatus;
  emailProviderStatus: EmailProviderStatus;
  storageStatus: StorageStatus;
  hasPermission: (permission: string) => boolean;
  login: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; pendingVerification?: boolean }>;
  signup: (payload: {
    name: string;
    email: string;
    password: string;
    organization?: string;
    role?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    pendingVerification?: boolean;
    message?: string;
    emailProviderConfigured?: boolean;
  }>;
  resendVerificationEmail: (emailOverride?: string) => Promise<{
    ok: boolean;
    error?: string;
    cooldownSeconds?: number;
    remainingThisHour?: number;
    message?: string;
  }>;
  verifyEmailToken: (token: string) => Promise<{
    ok: boolean;
    verified: boolean;
    error?: string;
    message?: string;
  }>;
  requestPasswordReset: (email: string) => Promise<{
    ok: boolean;
    error?: string;
    message?: string;
  }>;
  confirmPasswordReset: (payload: {
    token: string;
    newPassword: string;
    revokeOthers: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateProfile: (
    updates: Partial<Pick<AuthUser, 'name' | 'role' | 'organization' | 'stackTags'>>
  ) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const TOKEN_KEY = 'codepilot-session-token';
const LOCAL_USER_KEY = 'codepilot-session-user';
const PENDING_EMAIL_KEY = 'codepilot-pending-verify-email';

function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_USER_KEY);
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(() => {
    try {
      return localStorage.getItem(PENDING_EMAIL_KEY);
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [databaseStatus, setDatabaseStatus] = useState<DatabaseStatus>({
    configured: false,
    connected: false,
    pooled: false,
    directUrlConfigured: false,
    sslMode: 'require',
    message: 'Checking Neon PostgreSQL connection status...',
  });
  const [emailProviderStatus, setEmailProviderStatus] = useState<EmailProviderStatus>({
    configured: false,
    provider: 'unconfigured',
    message: 'Checking transactional email delivery status...',
  });
  const [storageStatus, setStorageStatus] = useState<StorageStatus>({
    permanentStorageConfigured: false,
    provider: 'local_server',
    bucket: 'local-workspace',
    message: 'Checking object storage configuration...',
  });

  const clearPendingState = () => {
    localStorage.removeItem(PENDING_EMAIL_KEY);
    setPendingVerificationEmail(null);
  };

  const setPendingState = (email: string) => {
    localStorage.setItem(PENDING_EMAIL_KEY, email);
    setPendingVerificationEmail(email);
  };

  const persistSession = useCallback((nextToken: string, nextUser: AuthUser) => {
    clearPendingState();
    if (nextToken) {
      localStorage.setItem(TOKEN_KEY, nextToken);
      setToken(nextToken);
    }
    localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(nextUser));
    setUser(nextUser);
  }, []);

  const refreshSession = useCallback(async () => {
    const storedToken = localStorage.getItem(TOKEN_KEY);
    try {
      const res = await fetch(apiUrl('/api/auth/status'), {
        credentials: 'include',
        headers: storedToken ? { Authorization: `Bearer ${storedToken}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        if (data.database) {
          const db = data.database;
          setDatabaseStatus({
            configured: Boolean(db.configured),
            connected: Boolean(db.connected),
            pooled: Boolean(db.pooled ?? db.pooledUrlConfigured),
            directUrlConfigured: Boolean(db.directUrlConfigured),
            sslMode: db.sslMode || 'require',
            latencyMs: db.latencyMs,
            message:
              db.message ||
              db.error ||
              (db.connected
                ? `Connected to Neon (${db.postgresVersion || 'PostgreSQL'}, ${db.latencyMs ?? 0}ms).`
                : 'Neon PostgreSQL is not configured yet.'),
          });
        }
        if (data.emailProvider) setEmailProviderStatus(data.emailProvider);
        if (data.storage) {
          const st = data.storage;
          setStorageStatus({
            permanentStorageConfigured: Boolean(st.permanentStorageConfigured),
            provider: st.provider || 'local_server',
            bucket: st.bucket || 'local-workspace',
            message:
              st.message ||
              st.notice ||
              'Source files are stored outside PostgreSQL on local server storage.',
          });
        }

        if (data.pendingVerification && data.pendingEmail) {
          setPendingState(data.pendingEmail);
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(LOCAL_USER_KEY);
          setToken(null);
          setUser(null);
        } else if (data.authenticated && data.user) {
          setUser(data.user);
          localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(data.user));
        } else {
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(LOCAL_USER_KEY);
          setToken(null);
          setUser(null);
        }
      }
    } catch {
      // Backend might be restarting briefly during dev reload
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const hasPermission = useCallback(
    (permission: string) => {
      if (!user) return false;
      if (user.systemRole === 'PLATFORM_ADMIN') return true;
      if (Array.isArray(user.permissions)) {
        return user.permissions.includes(permission);
      }
      const roleFallback: Record<SystemRole, string[]> = {
        PLATFORM_ADMIN: ['repo:read', 'repo:create', 'repo:edit', 'repo:delete', 'repo:share', 'patch:run_ai', 'patch:approve', 'version:restore', 'admin:org_manage', 'admin:platform_manage'],
        ORG_ADMIN: ['repo:read', 'repo:create', 'repo:edit', 'repo:delete', 'repo:share', 'patch:run_ai', 'patch:approve', 'version:restore', 'admin:org_manage'],
        DEVELOPER: ['repo:read', 'repo:create', 'repo:edit', 'repo:delete', 'repo:share', 'patch:run_ai', 'patch:approve', 'version:restore'],
        REVIEWER: ['repo:read', 'patch:approve'],
        VIEWER: ['repo:read'],
      };
      return (roleFallback[user.systemRole] || []).includes(permission);
    },
    [user]
  );

  const login = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    try {
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 403 && data.code === 'EMAIL_NOT_VERIFIED') {
          setPendingState(cleanEmail);
          return { ok: false, pendingVerification: true, error: data.error };
        }
        return { ok: false, error: data.error || 'Invalid email or password.' };
      }
      persistSession(data.token || '', data.user);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to reach authentication service.',
      };
    }
  };

  const signup = async (payload: {
    name: string;
    email: string;
    password: string;
    organization?: string;
    role?: string;
  }) => {
    try {
      const res = await fetch(apiUrl('/api/auth/signup'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: payload.name.trim(),
          email: payload.email.trim().toLowerCase(),
          password: payload.password,
          organization: payload.organization?.trim() || undefined,
          role: payload.role?.trim() || 'Software Engineer',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Unable to register account.' };
      }
      setPendingState(payload.email.trim().toLowerCase());
      return {
        ok: true,
        pendingVerification: true,
        message: data.message,
        emailProviderConfigured: Boolean(data.emailProviderConfigured),
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to register account.',
      };
    }
  };

  const resendVerificationEmail = async (emailOverride?: string) => {
    const email = (emailOverride || pendingVerificationEmail || '').trim().toLowerCase();
    if (!email) {
      return {
        ok: false,
        error: 'No pending verification email found. Please sign up or enter your email on Sign In.',
      };
    }
    try {
      const res = await fetch(apiUrl('/api/auth/resend-verification'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          ok: false,
          error: data.error || 'Could not resend verification email.',
          cooldownSeconds: data.cooldownRemainingSec,
        };
      }
      return {
        ok: true,
        cooldownSeconds: data.cooldownSeconds || 45,
        remainingThisHour: data.remainingThisHour,
        message: data.message,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to send verification email.',
      };
    }
  };

  const verifyEmailToken = async (verificationToken: string) => {
    try {
      const res = await fetch(apiUrl('/api/auth/verify-email'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: verificationToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          ok: false,
          verified: false,
          error: data.error || 'Verification link is invalid or expired.',
        };
      }
      clearPendingState();
      return {
        ok: true,
        verified: true,
        message: data.message || 'Email verified and account activated.',
      };
    } catch (err) {
      return {
        ok: false,
        verified: false,
        error: err instanceof Error ? err.message : 'Email verification request failed.',
      };
    }
  };

  const requestPasswordReset = async (email: string) => {
    try {
      const res = await fetch(apiUrl('/api/auth/forgot-password'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Unable to process recovery request.' };
      }
      return {
        ok: true,
        message: data.message,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Recovery service unreachable.',
      };
    }
  };

  const confirmPasswordReset = async (payload: {
    token: string;
    newPassword: string;
    revokeOthers: boolean;
  }) => {
    try {
      const res = await fetch(apiUrl('/api/auth/reset-password'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Unable to reset password.' };
      }
      if (payload.revokeOthers) {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(LOCAL_USER_KEY);
        setToken(null);
        setUser(null);
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Password reset failed.',
      };
    }
  };

  const updateProfile = async (
    updates: Partial<Pick<AuthUser, 'name' | 'role' | 'organization' | 'stackTags'>>
  ) => {
    if (!user) return false;
    try {
      const res = await fetch(apiUrl('/api/auth/profile'), {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(updates),
      });
      if (!res.ok) return false;
      const data = await res.json();
      const updatedUser: AuthUser = {
        ...data.user,
        avatarInitials: computeInitials(data.user.name),
      };
      setUser(updatedUser);
      localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(updatedUser));
      return true;
    } catch {
      return false;
    }
  };

  const logout = async () => {
    try {
      await fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch {
      // ignore network errors on logout
    }
    clearPendingState();
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(LOCAL_USER_KEY);
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        pendingVerificationEmail,
        databaseStatus,
        emailProviderStatus,
        storageStatus,
        hasPermission,
        login,
        signup,
        resendVerificationEmail,
        verifyEmailToken,
        requestPasswordReset,
        confirmPasswordReset,
        updateProfile,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
