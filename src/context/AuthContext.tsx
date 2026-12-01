import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  applyActionCode,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as updateFirebaseAuthProfile,
} from 'firebase/auth';
import { auth, googleProvider, syncFirebaseUserProfile } from '../lib/firebase';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
  backendRole?: 'developer' | 'admin';
  emailVerified?: boolean;
  organization: string;
  plan: 'Pro' | 'Enterprise' | 'Starter';
  stackTags: string[];
  avatarInitials: string;
  authProvider: 'session' | 'firebase';
}

interface ForgotPasswordResult {
  ok: boolean;
  error?: string;
  enclaveToken?: string;
  expiresInSeconds?: number;
  message?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  pendingVerificationEmail: string | null;
  firebaseStatus: {
    configured: boolean;
    message: string;
  };
  login: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; pendingVerification?: boolean }>;
  loginWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  signup: (payload: {
    name: string;
    email: string;
    password: string;
    organization?: string;
    role?: string;
  }) => Promise<{ ok: boolean; error?: string; pendingVerification?: boolean }>;
  resendVerificationEmail: () => Promise<{
    ok: boolean;
    error?: string;
    cooldownSeconds?: number;
    remainingThisHour?: number;
  }>;
  checkVerificationAndActivate: () => Promise<{
    ok: boolean;
    verified: boolean;
    error?: string;
  }>;
  completeEmailVerificationCode: (oobCode: string) => Promise<{
    ok: boolean;
    activated: boolean;
    error?: string;
  }>;
  loginWithDemoAccount: () => Promise<{ ok: boolean; error?: string }>;
  requestPasswordReset: (email: string) => Promise<ForgotPasswordResult>;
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
const PENDING_META_KEY = 'codepilot-pending-verify-meta';

function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

async function sendVerificationWithFallback(fbUser: NonNullable<typeof auth.currentUser>) {
  const actionCodeSettings = {
    url: `${window.location.origin}/auth/verify-callback`,
    handleCodeInApp: false,
  };
  try {
    await sendEmailVerification(fbUser, actionCodeSettings);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (
      msg.includes('unauthorized-continue-uri') ||
      msg.includes('invalid-continue-uri') ||
      msg.includes('missing-continue-uri')
    ) {
      await sendEmailVerification(fbUser);
      return;
    }
    throw err;
  }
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
  const [firebaseStatus, setFirebaseStatus] = useState({
    configured: true,
    message:
      'Firebase Auth & Cloud Firestore active (Email verification, Google Sign-In & owner-isolated profile sync).',
  });

  const clearPendingState = () => {
    localStorage.removeItem(PENDING_EMAIL_KEY);
    localStorage.removeItem(PENDING_META_KEY);
    setPendingVerificationEmail(null);
  };

  const setPendingState = (email: string, meta?: { name?: string; organization?: string }) => {
    localStorage.setItem(PENDING_EMAIL_KEY, email);
    if (meta) {
      localStorage.setItem(PENDING_META_KEY, JSON.stringify(meta));
    }
    setPendingVerificationEmail(email);
  };

  const persistSession = useCallback((nextToken: string, nextUser: AuthUser) => {
    clearPendingState();
    localStorage.setItem(TOKEN_KEY, nextToken);
    localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const refreshSession = useCallback(async () => {
    const storedToken = localStorage.getItem(TOKEN_KEY);
    try {
      const res = await fetch('/api/auth/status', {
        credentials: 'include',
        headers: storedToken ? { Authorization: `Bearer ${storedToken}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        if (data.firebase) {
          setFirebaseStatus(data.firebase);
        }
        if (data.pendingVerification && data.user?.email) {
          setPendingState(data.user.email);
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(LOCAL_USER_KEY);
          setToken(null);
          setUser(null);
        } else if (data.authenticated && data.user) {
          setUser(data.user);
          localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(data.user));
        } else if (storedToken) {
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(LOCAL_USER_KEY);
          setToken(null);
          setUser(null);
        }
      }
    } catch {
      // Backend might be restarting during dev reloads; preserve session gracefully
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser && !fbUser.emailVerified && fbUser.email) {
        setPendingState(fbUser.email);
      }
    });
    return () => unsub();
  }, []);

  const exchangeFirebaseToken = useCallback(
    async (
      fbUser: NonNullable<typeof auth.currentUser>,
      meta?: { displayName?: string; organization?: string }
    ): Promise<{
      ok: boolean;
      pendingVerification?: boolean;
      error?: string;
    }> => {
      const idToken = await fbUser.getIdToken(true);
      const res = await fetch('/api/auth/firebase', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken,
          displayName: meta?.displayName || fbUser.displayName,
          organization: meta?.organization,
        }),
      });
      const data = await res.json();

      if (res.status === 202 || data.pendingVerification) {
        if (fbUser.email) {
          setPendingState(fbUser.email, {
            name: meta?.displayName || fbUser.displayName || undefined,
            organization: meta?.organization,
          });
        }
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(LOCAL_USER_KEY);
        setToken(null);
        setUser(null);
        return {
          ok: false,
          pendingVerification: true,
          error: data.message || 'Email verification is pending. Check your inbox.',
        };
      }

      if (!res.ok) {
        return { ok: false, error: data.error || 'Authentication verification failed.' };
      }

      try {
        await syncFirebaseUserProfile({
          uid: fbUser.uid,
          name: data.user?.name || fbUser.displayName || 'Developer',
          email: data.user?.email || fbUser.email || '',
          engineeringTitle: data.user?.role,
          organization: data.user?.organization,
          stackTags: data.user?.stackTags,
        });
      } catch {
        // Firestore profile sync failure should not block verified session login
      }

      persistSession(data.token, data.user);
      return { ok: true };
    },
    [persistSession]
  );

  const login = async (email: string, password: string) => {
    const cleanEmail = email.trim();
    const isDemoAccount = cleanEmail.toLowerCase() === 'developer@codepilot.dev';

    if (!isDemoAccount) {
      try {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        await cred.user.reload();
        const freshUser = auth.currentUser || cred.user;
        const result = await exchangeFirebaseToken(freshUser);
        if (result.ok || result.pendingVerification) {
          return result;
        }
        return result;
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        const shouldFallbackLocal =
          code === 'auth/user-not-found' ||
          code === 'auth/operation-not-allowed' ||
          code === 'auth/invalid-credential';
        if (!shouldFallbackLocal) {
          if (code === 'auth/too-many-requests') {
            return { ok: false, error: 'Too many failed login attempts. Try again shortly or reset your password.' };
          }
          if (code === 'auth/wrong-password') {
            return { ok: false, error: 'Invalid email or password.' };
          }
          return { ok: false, error: err instanceof Error ? err.message : 'Firebase login failed.' };
        }
      }
    }

    try {
      const res = await fetch('/api/auth/login', {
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
      persistSession(data.token, data.user);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to reach authentication service.',
      };
    }
  };

  const loginWithGoogle = async () => {
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      const res = await exchangeFirebaseToken(credential.user);
      return { ok: res.ok, error: res.error };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message.includes('popup-closed-by-user')
            ? 'Google Sign-In popup was closed before completing authentication.'
            : err.message
          : 'Google Sign-In failed.';
      return { ok: false, error: message };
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
      const cred = await createUserWithEmailAndPassword(
        auth,
        payload.email.trim(),
        payload.password
      );
      await updateFirebaseAuthProfile(cred.user, { displayName: payload.name.trim() });
      await sendVerificationWithFallback(cred.user);

      // Register resend timestamp on server
      await fetch('/api/auth/verification-resend-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: payload.email.trim() }),
      }).catch(() => {});

      const exchange = await exchangeFirebaseToken(cred.user, {
        displayName: payload.name.trim(),
        organization: payload.organization?.trim(),
      });

      if (exchange.pendingVerification) {
        return { ok: true, pendingVerification: true };
      }
      return exchange;
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/email-already-in-use') {
        return { ok: false, error: 'An account with this email already exists. Sign in or verify your existing email.' };
      }
      if (code === 'auth/operation-not-allowed') {
        return {
          ok: false,
          error:
            'Email/Password sign-up is disabled in Firebase Console. Enable Email/Password under Authentication -> Sign-in method, or use Continue with Google.',
        };
      }
      if (code === 'auth/weak-password') {
        return { ok: false, error: 'Password does not meet security requirements.' };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to register account.',
      };
    }
  };

  const resendVerificationEmail = async () => {
    const fbUser = auth.currentUser;
    const email = fbUser?.email || pendingVerificationEmail;
    if (!email) {
      return { ok: false, error: 'No pending verification session found. Please sign in or sign up again.' };
    }

    try {
      const checkRes = await fetch('/api/auth/verification-resend-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const checkData = await checkRes.json();
      if (!checkRes.ok || !checkData.allowed) {
        return {
          ok: false,
          error: checkData.error || 'Resend cooldown active.',
          cooldownSeconds: checkData.cooldownRemainingSec || 45,
        };
      }

      if (!fbUser) {
        return {
          ok: false,
          error: 'Sign in with your email and password first to trigger a new verification email.',
        };
      }

      await fbUser.reload();
      if (fbUser.emailVerified) {
        await exchangeFirebaseToken(fbUser);
        return { ok: true, cooldownSeconds: 0 };
      }

      await sendVerificationWithFallback(fbUser);
      return {
        ok: true,
        cooldownSeconds: checkData.cooldownSeconds || 45,
        remainingThisHour: checkData.remainingThisHour,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not resend verification email.',
      };
    }
  };

  const checkVerificationAndActivate = async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      return {
        ok: false,
        verified: false,
        error: 'Session not attached to Firebase Auth. Sign in with your verified email and password.',
      };
    }
    try {
      await fbUser.reload();
      const refreshed = auth.currentUser || fbUser;
      if (!refreshed.emailVerified) {
        return {
          ok: true,
          verified: false,
          error: 'Email is still marked unverified. Click the link in your inbox, then check again.',
        };
      }

      let meta: { name?: string; organization?: string } = {};
      try {
        const raw = localStorage.getItem(PENDING_META_KEY);
        if (raw) meta = JSON.parse(raw);
      } catch {
        // ignore
      }

      const exchange = await exchangeFirebaseToken(refreshed, {
        displayName: meta.name,
        organization: meta.organization,
      });
      if (!exchange.ok) {
        return { ok: false, verified: true, error: exchange.error };
      }
      return { ok: true, verified: true };
    } catch (err) {
      return {
        ok: false,
        verified: false,
        error: err instanceof Error ? err.message : 'Verification check failed.',
      };
    }
  };

  const completeEmailVerificationCode = async (oobCode: string) => {
    try {
      await applyActionCode(auth, oobCode);
      if (auth.currentUser) {
        await auth.currentUser.reload();
        if (auth.currentUser.emailVerified) {
          const exchange = await exchangeFirebaseToken(auth.currentUser);
          if (exchange.ok) {
            return { ok: true, activated: true };
          }
          return { ok: true, activated: false, error: exchange.error };
        }
      }
      return { ok: true, activated: false };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/expired-action-code') {
        return {
          ok: false,
          activated: false,
          error: 'This verification link has expired. Request a new verification email below.',
        };
      }
      if (code === 'auth/invalid-action-code') {
        if (auth.currentUser) {
          await auth.currentUser.reload();
          if (auth.currentUser.emailVerified) {
            const exchange = await exchangeFirebaseToken(auth.currentUser);
            return { ok: true, activated: Boolean(exchange.ok) };
          }
        }
        return {
          ok: false,
          activated: false,
          error: 'This verification link was already used or is invalid. If you already verified, sign in directly.',
        };
      }
      return {
        ok: false,
        activated: false,
        error: err instanceof Error ? err.message : 'Unable to verify email code.',
      };
    }
  };

  const loginWithDemoAccount = async () => {
    return login('developer@codepilot.dev', 'CodePilot!2026');
  };

  const requestPasswordReset = async (email: string): Promise<ForgotPasswordResult> => {
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Unable to process recovery request.' };
      }
      return {
        ok: true,
        enclaveToken: data.enclaveToken,
        expiresInSeconds: data.expiresInSeconds,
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
      const res = await fetch('/api/auth/reset-password', {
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
      const res = await fetch('/api/auth/profile', {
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

      if (auth.currentUser) {
        try {
          await syncFirebaseUserProfile({
            uid: auth.currentUser.uid,
            name: updatedUser.name,
            email: updatedUser.email,
            engineeringTitle: updatedUser.role,
            organization: updatedUser.organization,
            stackTags: updatedUser.stackTags,
          });
        } catch {
          // Keep server update intact if Firestore offline
        }
      }

      setUser(updatedUser);
      localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(updatedUser));
      return true;
    } catch {
      return false;
    }
  };

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch {
      // ignore network error on logout
    }
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
    } catch {
      // ignore Firebase signOut errors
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
        firebaseStatus,
        login,
        loginWithGoogle,
        signup,
        resendVerificationEmail,
        checkVerificationAndActivate,
        completeEmailVerificationCode,
        loginWithDemoAccount,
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
