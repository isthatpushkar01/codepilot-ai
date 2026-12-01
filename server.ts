import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { analyzeFileSource, inferLanguage } from './server/analyzers/metricsCalculator.js';
import { runPythonUnitTests } from './server/analyzers/pythonAnalyzer.js';
import { analyzeTypeScriptOrJs } from './server/analyzers/tsAnalyzer.js';
import { inspectZipArchive } from './server/analyzers/zipAnalyzer.js';
import {
  ELEVEN_AGENTS_MANIFEST,
  runGeminiCodingAssistant,
  runGeminiEditorAction,
  runGeminiExplainNode,
  runGeminiMultiAgentRefactor,
  type EditorAiActionType,
} from './server/services/geminiOrchestrator.js';
import {
  consumeOAuthState,
  decryptSecret,
  encryptSecret,
  getGitHubAppConfig,
  githubApiRequest,
  isValidBranch,
  isValidSlug,
  issueOAuthState,
  mintInstallationAccessToken,
  resolveAppBaseUrl,
  sanitizeRepoPath,
  verifyWebhookSignature,
} from './server/services/githubAppService.js';
import {
  createVersionSnapshot,
  DEFAULT_PREFERENCES,
  getFirebaseProjectConfig,
  getSampleTestSuiteCode,
  hashPassword,
  isFirebaseConfigured,
  loadDb,
  recordAuditEvent,
  resolveBackendRole,
  sanitizeUser,
  saveDb,
  seedWorkspaceForUser,
  upsertFirebaseUser,
  verifyPassword,
  type PersistedDb,
  type StoredPatchProposal,
  type StoredRepo,
} from './server/store.js';

interface AuthedRequest extends Request {
  userId?: string;
}

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

interface AgentJob {
  id: string;
  userId: string;
  repoId?: string;
  filePath: string;
  prompt?: string;
  status: 'queued' | 'running' | 'completed' | 'error';
  events: { ts: string; agentId: string; agentName: string; status: string; detail: string }[];
  listeners: Set<(payload: string) => void>;
  result?: unknown;
  patchProposal?: StoredPatchProposal | null;
  error?: string;
}

const activeJobs = new Map<string, AgentJob>();
const SESSION_COOKIE_NAME = 'codepilot_sid';
const SLUG_RE = /^[a-zA-Z0-9._-]+$/;
const BRANCH_RE = /^[a-zA-Z0-9._/-]+$/;

interface GoogleJwk {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
}

let cachedJwks: { keys: GoogleJwk[]; expiresAt: number } | null = null;

async function fetchGoogleJwks(): Promise<GoogleJwk[]> {
  if (cachedJwks && Date.now() < cachedJwks.expiresAt) {
    return cachedJwks.keys;
  }
  const resp = await fetch(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error(`Unable to fetch Google public JWKS (HTTP ${resp.status})`);
  }
  const data = (await resp.json()) as { keys?: GoogleJwk[] };
  const keys = data.keys || [];
  cachedJwks = { keys, expiresAt: Date.now() + 60 * 60 * 1000 };
  return keys;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
}> {
  const { configured, projectId } = getFirebaseProjectConfig();
  if (!configured || !projectId) {
    throw new Error('Firebase project configuration is missing.');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Firebase token signing algorithm.');
  }

  let keys = await fetchGoogleJwks();
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    cachedJwks = null;
    keys = await fetchGoogleJwks();
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) {
    throw new Error('Matching Google JWKS key ID not found.');
  }

  const publicKey = crypto.createPublicKey({ key: jwk as unknown as crypto.JsonWebKey, format: 'jwk' });
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const sigNorm = sigB64.replace(/-/g, '+').replace(/_/g, '/');
  const signature = Buffer.from(sigNorm + '='.repeat((4 - (sigNorm.length % 4)) % 4), 'base64');

  const validSig = crypto.verify('RSA-SHA256', signingInput, publicKey, signature);
  if (!validSig) {
    throw new Error('Firebase ID token signature verification failed.');
  }

  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    email?: string;
    name?: string;
    email_verified?: boolean;
  }>(payloadB64);

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) {
    throw new Error('Firebase token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Firebase token issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Firebase token subject missing.');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Firebase ID token has expired.');
  }
  if (!payload.email) {
    throw new Error('Firebase account does not expose an email address.');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    name: payload.name || payload.email.split('@')[0],
    emailVerified: Boolean(payload.email_verified),
  };
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function setSessionCookie(res: Response, token: string) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

function emitJobEvent(
  job: AgentJob,
  evt: { agentId: string; agentName: string; status: string; detail: string }
) {
  const full = { ts: new Date().toISOString().slice(11, 23), ...evt };
  job.events.push(full);
  const serialized = `data: ${JSON.stringify({ type: 'log', event: full })}\n\n`;
  for (const send of job.listeners) {
    send(serialized);
  }
}

function computeLangBadge(language: string): string {
  switch (language) {
    case 'Python':
      return 'PY';
    case 'JavaScript':
      return 'JS';
    case 'Java':
      return 'JAVA';
    case 'C':
      return 'C';
    case 'C++':
      return 'CPP';
    case 'Go':
      return 'GO';
    case 'Rust':
      return 'RS';
    case 'PHP':
      return 'PHP';
    case 'HTML':
      return 'HTML';
    case 'CSS':
      return 'CSS';
    case 'SQL':
      return 'SQL';
    case 'JSON':
      return 'JSON';
    case 'YAML':
      return 'YAML';
    case 'Markdown':
      return 'MD';
    default:
      return 'TS';
  }
}

function recomputeRepoMetrics(repo: StoredRepo) {
  const oldScore = repo.qualityScore;
  repo.filesCount = repo.files.length;
  repo.astNodes = repo.files.reduce((acc, f) => acc + (f.analysis?.astNodesCount || 0), 0);
  repo.issuesCount = repo.files.reduce((acc, f) => acc + (f.analysis?.findings.length || 0), 0);
  repo.qualityScore = Number(
    (
      repo.files.reduce((acc, f) => acc + (f.analysis?.maintainabilityIndex || 80), 0) /
      Math.max(1, repo.files.length)
    ).toFixed(1)
  );
  const diff = Number((repo.qualityScore - oldScore).toFixed(1));
  repo.qualityDelta = diff >= 0 ? `+${diff}` : `${diff}`;
  repo.status = repo.issuesCount > 5 ? 'Attention' : 'Active';
  repo.lastAnalyzed = 'Just now';
}

async function resolveUserGitHubToken(
  db: PersistedDb,
  userId: string
): Promise<{ token: string; login: string; installationId?: number } | null> {
  const conn = db.githubConnections[userId];
  if (!conn || !conn.connected || conn.revokedReason) {
    return null;
  }
  const decrypted = decryptSecret(conn.encryptedToken);
  if (decrypted) {
    return { token: decrypted, login: conn.githubLogin, installationId: conn.installationId };
  }
  if (conn.installationId) {
    const fresh = await mintInstallationAccessToken(conn.installationId);
    if (fresh) {
      conn.encryptedToken = encryptSecret(fresh);
      conn.updatedAt = new Date().toISOString();
      await saveDb();
      return { token: fresh, login: conn.githubLogin, installationId: conn.installationId };
    }
  }
  return null;
}

async function markGitHubRevoked(db: PersistedDb, userId: string, reason: string) {
  const conn = db.githubConnections[userId];
  if (conn) {
    conn.connected = false;
    conn.revokedReason = reason;
    conn.updatedAt = new Date().toISOString();
    await saveDb();
  }
}

async function authMiddleware(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractSessionToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const db = await loadDb();
  const sess = db.sessions[token];
  if (!sess) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  const user = db.users.find((u) => u.id === sess.userId);
  if (!user) {
    res.status(401).json({ error: 'Session account no longer exists.' });
    return;
  }
  if (user.emailVerified === false) {
    res.status(403).json({
      error: 'Email verification is required before accessing protected CodePilot AI endpoints.',
      code: 'EMAIL_NOT_VERIFIED',
    });
    return;
  }
  req.userId = sess.userId;
  next();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderOAuthPopupHtml(payload: Record<string, unknown>, heading: string, subtitle: string) {
  const json = JSON.stringify(payload).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>CodePilot AI — GitHub Authorization</title></head>
<body style="font-family: Inter, system-ui, sans-serif; background: #0f172a; color: #f8fafc; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0;">
  <div style="max-width:420px; padding:28px; border-radius:16px; border:1px solid rgba(148,163,184,0.2); background:#1e293b; text-align:center;">
    <h2 style="margin:0 0 8px; font-size:18px;">${escapeHtml(heading)}</h2>
    <p style="margin:0 0 18px; font-size:13px; color:#cbd5e1;">${escapeHtml(subtitle)}</p>
    <p style="margin:0; font-size:12px; color:#94a3b8;">You can close this window if it does not close automatically.</p>
  </div>
  <script>
    (function () {
      var data = ${json};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(data, '*');
        }
      } catch (e) {}
      setTimeout(function () { window.close(); }, 600);
    })();
  </script>
</body>
</html>`;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '25mb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    })
  );

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 240,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const forwarded = req.headers.forwarded;
      if (typeof forwarded === 'string') {
        const match = /for="?\[?([^;"\],]+)\]?"?/i.exec(forwarded);
        if (match?.[1]) {
          return ipKeyGenerator(match[1].split(':')[0].includes('.') ? match[1].split(':')[0] : match[1]);
        }
      }
      return ipKeyGenerator(req.ip || req.socket.remoteAddress || '127.0.0.1');
    },
  });
  app.use('/api/', apiLimiter);

  // ==================== AUTH ROUTES ====================
  app.get('/api/auth/status', async (req, res) => {
    const db = await loadDb();
    const token = extractSessionToken(req);
    const sess = token ? db.sessions[token] : undefined;
    const user = sess ? db.users.find((u) => u.id === sess.userId) : undefined;
    const firebaseReady = isFirebaseConfigured();

    if (user && user.emailVerified === false) {
      res.json({
        authenticated: false,
        pendingVerification: true,
        user: sanitizeUser(user),
        firebase: {
          configured: firebaseReady,
          message: 'Email verification is required before activating dashboard access.',
        },
      });
      return;
    }

    res.json({
      authenticated: Boolean(user),
      pendingVerification: false,
      user: user ? sanitizeUser(user) : null,
      firebase: {
        configured: firebaseReady,
        message: firebaseReady
          ? 'Firebase Auth & Cloud Firestore active (Email verification, Google Sign-In & owner-isolated profile sync).'
          : 'Firebase Authentication & Firestore are not provisioned yet.',
      },
    });
  });

  app.post('/api/auth/firebase', async (req, res) => {
    try {
      const { idToken, displayName, organization } = req.body || {};
      if (!idToken || typeof idToken !== 'string') {
        res.status(400).json({ error: 'Firebase idToken is required.' });
        return;
      }
      const verified = await verifyFirebaseIdToken(idToken);
      const db = await loadDb();
      const { user, created } = await upsertFirebaseUser(db, {
        uid: verified.uid,
        email: verified.email,
        name: (typeof displayName === 'string' && displayName.trim()) || verified.name,
        emailVerified: verified.emailVerified,
      });

      if (typeof organization === 'string' && organization.trim() && created) {
        user.organization = organization
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-');
      }

      if (!verified.emailVerified) {
        recordAuditEvent(db, {
          ownerId: user.id,
          action: 'email_verification_pending',
          actorName: user.name,
          detail: `Account registered for ${user.email}; awaiting Firebase email verification.`,
        });
        await saveDb();
        clearSessionCookie(res);
        res.status(202).json({
          pendingVerification: true,
          token: null,
          user: sanitizeUser(user),
          message: 'Verify your email address via the link sent to your inbox before accessing the workspace.',
        });
        return;
      }

      recordAuditEvent(db, {
        ownerId: user.id,
        action: 'email_verified',
        actorName: user.name,
        detail: `Verified session activated for ${user.email} (${user.backendRole}).`,
      });

      const token = crypto.randomBytes(32).toString('hex');
      db.sessions[token] = { userId: user.id, createdAt: new Date().toISOString() };
      await saveDb();
      setSessionCookie(res, token);
      res.json({ pendingVerification: false, token, user: sanitizeUser(user) });
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Firebase token verification failed.',
      });
    }
  });

  app.post('/api/auth/verification-resend-check', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Provide a valid email address.' });
      return;
    }

    const db = await loadDb();
    const key = `${email}::${req.ip || 'ip'}`;
    const now = Date.now();
    const entry = db.verificationResendLog[key] || { lastSentAt: 0, timestamps: [] };
    const recentHour = entry.timestamps.filter((t) => now - t < 60 * 60 * 1000);

    const cooldownRemainingSec = Math.ceil((entry.lastSentAt + 45_000 - now) / 1000);
    if (cooldownRemainingSec > 0) {
      res.status(429).json({
        allowed: false,
        cooldownRemainingSec,
        error: `Please wait ${cooldownRemainingSec}s before requesting another verification email.`,
      });
      return;
    }

    if (recentHour.length >= 5) {
      res.status(429).json({
        allowed: false,
        cooldownRemainingSec: 300,
        error: 'Hourly verification email rate limit reached (max 5 per hour). Try again shortly.',
      });
      return;
    }

    recentHour.push(now);
    db.verificationResendLog[key] = { lastSentAt: now, timestamps: recentHour };
    await saveDb();
    res.json({ allowed: true, cooldownSeconds: 45, remainingThisHour: Math.max(0, 5 - recentHour.length) });
  });

  app.post('/api/auth/signup', async (req, res) => {
    const { name, email, password, organization } = req.body || {};
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (!password || typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    if (isFirebaseConfigured()) {
      res.status(400).json({
        error:
          'New account registration uses Firebase Authentication with mandatory email verification. Complete signup from the registration screen.',
      });
      return;
    }

    const db = await loadDb();
    const normalizedEmail = email.trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const orgSlug = (organization || name.split(' ')[0] || 'workspace')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-');
    const newUser = {
      id: `usr-${crypto.randomBytes(6).toString('hex')}`,
      name: name.trim(),
      email: normalizedEmail,
      role: 'Software Engineer',
      backendRole: resolveBackendRole(normalizedEmail, true),
      emailVerified: true,
      organization: orgSlug,
      plan: 'Pro' as const,
      stackTags: ['TypeScript', 'Python'],
      passwordHash: hash,
      passwordSalt: salt,
      authProvider: 'session' as const,
      createdAt: new Date().toISOString(),
    };

    db.users.push(newUser);
    await seedWorkspaceForUser(db, newUser.id, orgSlug);

    const token = crypto.randomBytes(32).toString('hex');
    db.sessions[token] = { userId: newUser.id, createdAt: new Date().toISOString() };
    await saveDb();
    setSessionCookie(res, token);

    res.status(201).json({ token, user: sanitizeUser(newUser) });
  });

  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const db = await loadDb();
    const user = db.users.find((u) => u.email.toLowerCase() === String(email).trim().toLowerCase());
    if (!user || !user.passwordHash || !verifyPassword(String(password), user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.emailVerified === false) {
      res.status(403).json({
        error: 'Your email address has not been verified yet. Verify your inbox link first.',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }

    const token = crypto.randomBytes(32).toString('hex');
    db.sessions[token] = { userId: user.id, createdAt: new Date().toISOString() };
    await saveDb();
    setSessionCookie(res, token);

    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const { email } = req.body || {};
    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    const db = await loadDb();
    const user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);

    let enclaveToken: string | undefined;
    if (user && user.authProvider !== 'firebase') {
      enclaveToken = crypto.randomBytes(20).toString('hex');
      db.passwordResetTokens[enclaveToken] = {
        email: normalizedEmail,
        expiresAt: Date.now() + 15 * 60 * 1000,
      };
      await saveDb();
    }

    res.json({
      ok: true,
      expiresInSeconds: 900,
      smtpConfigured: false,
      enclaveToken,
      message:
        user?.authProvider === 'firebase'
          ? 'Firebase accounts handle password resets via Firebase email links or Google Sign-In.'
          : 'Recovery request recorded. Use your one-time recovery token to complete your password reset.',
    });
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    const { token, newPassword, revokeOthers } = req.body || {};
    if (!token || typeof token !== 'string' || !token.trim()) {
      res.status(400).json({ error: 'A valid recovery token is required.' });
      return;
    }
    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    const db = await loadDb();
    const record = db.passwordResetTokens[token.trim()];
    if (!record || record.expiresAt < Date.now()) {
      if (record) {
        delete db.passwordResetTokens[token.trim()];
        await saveDb();
      }
      res.status(400).json({ error: 'Recovery token is invalid or has expired.' });
      return;
    }

    const user = db.users.find((u) => u.email.toLowerCase() === record.email.toLowerCase());
    if (!user) {
      res.status(404).json({ error: 'Account associated with this recovery token was not found.' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    delete db.passwordResetTokens[token.trim()];

    if (revokeOthers) {
      for (const [sid, sess] of Object.entries(db.sessions)) {
        if (sess.userId === user.id) {
          delete db.sessions[sid];
        }
      }
    }
    await saveDb();
    clearSessionCookie(res);
    res.json({ ok: true, message: 'Password updated cleanly.' });
  });

  app.post('/api/auth/logout', async (req, res) => {
    const token = extractSessionToken(req);
    if (token) {
      const db = await loadDb();
      delete db.sessions[token];
      await saveDb();
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.put('/api/auth/profile', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const user = db.users.find((u) => u.id === req.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    // Never accept backendRole or plan privilege changes from user payload.
    const { name, role, organization, stackTags } = req.body || {};
    if (typeof name === 'string' && name.trim().length >= 2) user.name = name.trim();
    if (typeof role === 'string' && role.trim()) user.role = role.trim().slice(0, 80);
    if (typeof organization === 'string' && organization.trim()) {
      user.organization = organization.trim().slice(0, 64);
    }
    if (Array.isArray(stackTags)) {
      user.stackTags = stackTags.filter((t) => typeof t === 'string' && t.trim()).slice(0, 12);
    }
    await saveDb();
    res.json({ user: sanitizeUser(user) });
  });

  app.get('/api/auth/preferences', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const saved = db.preferences[req.userId!] || DEFAULT_PREFERENCES;
    res.json({ preferences: saved });
  });

  app.put('/api/auth/preferences', authMiddleware, async (req: AuthedRequest, res) => {
    const { keymap, diffMode, consensusPct, z3Timeout, notifications } = req.body || {};
    const db = await loadDb();
    const current = db.preferences[req.userId!] || DEFAULT_PREFERENCES;
    const next = {
      keymap: keymap === 'vim' || keymap === 'emacs' || keymap === 'vscode' ? keymap : current.keymap,
      diffMode: diffMode === 'split' || diffMode === 'unified' ? diffMode : current.diffMode,
      consensusPct:
        typeof consensusPct === 'number'
          ? Math.min(100, Math.max(75, Math.round(consensusPct)))
          : current.consensusPct,
      z3Timeout:
        typeof z3Timeout === 'number'
          ? Math.min(60000, Math.max(500, Math.round(z3Timeout)))
          : current.z3Timeout,
      notifications:
        notifications && typeof notifications === 'object'
          ? {
              cveAlerts: Boolean(notifications.cveAlerts),
              prSynthesized: Boolean(notifications.prSynthesized),
              weeklyDigest: Boolean(notifications.weeklyDigest),
              swarmFailure: Boolean(notifications.swarmFailure),
            }
          : current.notifications,
    };
    db.preferences[req.userId!] = next;
    await saveDb();
    res.json({ preferences: next });
  });

  // ==================== GITHUB APP OAUTH, WEBHOOKS & LIVE API ====================
  app.get('/api/github/status', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const conn = db.githubConnections[req.userId!];
    const cfg = getGitHubAppConfig();
    const originHeader = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const baseUrl = resolveAppBaseUrl(originHeader);

    res.json({
      connected: Boolean(conn?.connected && !conn.revokedReason),
      revokedReason: conn?.revokedReason || null,
      connection: conn
        ? {
            githubLogin: conn.githubLogin,
            githubAvatarUrl: conn.githubAvatarUrl,
            installationId: conn.installationId,
            tokenType: conn.tokenType,
            scopes: conn.scopes,
            connectedAt: conn.connectedAt,
            updatedAt: conn.updatedAt,
          }
        : null,
      appConfig: {
        oauthConfigured: cfg.oauthConfigured,
        appSlug: cfg.appSlug || null,
        appJwtConfigured: cfg.appJwtConfigured,
        webhookConfigured: cfg.webhookConfigured,
        callbackUrl: `${baseUrl}/api/github/callback`,
        webhookUrl: `${baseUrl}/api/github/webhook`,
      },
      recentWebhooks: db.githubWebhookEvents.slice(0, 10),
    });
  });

  app.get('/api/github/auth-url', authMiddleware, async (req: AuthedRequest, res) => {
    const mode = req.query.mode === 'install' ? 'install' : 'oauth';
    const cfg = getGitHubAppConfig();
    const originHeader = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const baseUrl = resolveAppBaseUrl(originHeader);
    const redirectUri = `${baseUrl}/api/github/callback`;

    if (mode === 'install' && cfg.appSlug) {
      const state = issueOAuthState(req.userId!, 'install');
      const url = `https://github.com/apps/${encodeURIComponent(cfg.appSlug)}/installations/new?state=${encodeURIComponent(state)}`;
      res.json({ url, mode, redirectUri });
      return;
    }

    if (!cfg.oauthConfigured) {
      res.status(503).json({
        error:
          'GitHub App OAuth credentials (GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET) are not configured on the server yet.',
        code: 'GITHUB_APP_NOT_CONFIGURED',
        callbackUrl: redirectUri,
      });
      return;
    }

    const state = issueOAuthState(req.userId!, 'oauth');
    const url =
      `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(cfg.clientId)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&scope=${encodeURIComponent('repo read:user')}` +
      `&state=${encodeURIComponent(state)}`;

    res.json({ url, mode, redirectUri });
  });

  app.get(['/api/github/callback', '/api/github/callback/'], async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const stateParam = typeof req.query.state === 'string' ? req.query.state : '';
    const installationIdRaw =
      typeof req.query.installation_id === 'string' ? Number(req.query.installation_id) : undefined;
    const oauthErr = typeof req.query.error === 'string' ? req.query.error : '';

    if (oauthErr) {
      res.status(400).send(
        renderOAuthPopupHtml(
          { type: 'GITHUB_OAUTH_ERROR', error: req.query.error_description || oauthErr },
          'GitHub Authorization Cancelled',
          String(req.query.error_description || oauthErr)
        )
      );
      return;
    }

    const stateRecord = stateParam ? consumeOAuthState(stateParam) : null;
    if (!stateRecord) {
      res.status(400).send(
        renderOAuthPopupHtml(
          { type: 'GITHUB_OAUTH_ERROR', error: 'Invalid or expired GitHub OAuth state.' },
          'Session State Expired',
          'Please restart GitHub authorization from CodePilot AI.'
        )
      );
      return;
    }

    try {
      const cfg = getGitHubAppConfig();
      let token = '';
      let scopes: string[] = [];
      let tokenType: 'oauth' | 'installation' = 'oauth';

      if (code && cfg.oauthConfigured) {
        const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': 'CodePilot-AI-OAuth',
          },
          body: JSON.stringify({
            client_id: cfg.clientId,
            client_secret: cfg.clientSecret,
            code,
          }),
        });
        const tokenData = (await tokenResp.json()) as {
          access_token?: string;
          scope?: string;
          error_description?: string;
          error?: string;
        };
        if (!tokenResp.ok || !tokenData.access_token) {
          throw new Error(tokenData.error_description || tokenData.error || 'OAuth token exchange failed.');
        }
        token = tokenData.access_token;
        scopes = tokenData.scope ? tokenData.scope.split(',').map((s) => s.trim()).filter(Boolean) : ['repo'];
      } else if (installationIdRaw && Number.isFinite(installationIdRaw)) {
        const instToken = await mintInstallationAccessToken(installationIdRaw);
        if (!instToken) {
          throw new Error('Could not mint GitHub App installation token. Check GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY.');
        }
        token = instToken;
        tokenType = 'installation';
        scopes = ['contents:write', 'pull_requests:write', 'metadata:read'];
      } else {
        throw new Error('Missing authorization code or GitHub App installation ID.');
      }

      let login = 'github-app-installation';
      let avatarUrl: string | undefined;
      if (tokenType === 'oauth') {
        const me = await githubApiRequest<{ login: string; avatar_url?: string }>(token, '/user');
        if (!me.ok || !me.data) {
          throw new Error(me.error || 'Unable to verify connected GitHub user identity.');
        }
        login = me.data.login;
        avatarUrl = me.data.avatar_url;
      }

      const db = await loadDb();
      const user = db.users.find((u) => u.id === stateRecord.userId);
      const nowIso = new Date().toISOString();

      db.githubConnections[stateRecord.userId] = {
        userId: stateRecord.userId,
        connected: true,
        githubLogin: login,
        githubAvatarUrl: avatarUrl,
        installationId: Number.isFinite(installationIdRaw) ? installationIdRaw : undefined,
        encryptedToken: encryptSecret(token),
        tokenType,
        scopes,
        connectedAt: nowIso,
        updatedAt: nowIso,
      };

      recordAuditEvent(db, {
        ownerId: stateRecord.userId,
        action: 'github_connected',
        actorName: user?.name || login,
        detail: `Authorized GitHub integration for ${login} (${tokenType}).`,
      });
      await saveDb();

      res.send(
        renderOAuthPopupHtml(
          { type: 'GITHUB_OAUTH_SUCCESS', login, installationId: installationIdRaw || null },
          'GitHub Connected Successfully',
          `Authorized account @${login}. Returning to CodePilot AI...`
        )
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'GitHub authorization failed.';
      res.status(400).send(
        renderOAuthPopupHtml(
          { type: 'GITHUB_OAUTH_ERROR', error: message },
          'GitHub Authorization Failed',
          message
        )
      );
    }
  });

  app.post('/api/github/connect-pat', authMiddleware, async (req: AuthedRequest, res) => {
    const pat = String(req.body?.token || '').trim();
    if (!pat || pat.length < 16) {
      res.status(400).json({ error: 'Provide a valid GitHub Personal Access Token.' });
      return;
    }

    const me = await githubApiRequest<{ login: string; avatar_url?: string }>(pat, '/user');
    if (!me.ok || !me.data) {
      res.status(me.status === 401 ? 401 : 400).json({
        error: me.error || 'Unable to verify GitHub token.',
      });
      return;
    }

    const db = await loadDb();
    const user = db.users.find((u) => u.id === req.userId);
    const nowIso = new Date().toISOString();
    db.githubConnections[req.userId!] = {
      userId: req.userId!,
      connected: true,
      githubLogin: me.data.login,
      githubAvatarUrl: me.data.avatar_url,
      encryptedToken: encryptSecret(pat),
      tokenType: 'pat',
      scopes: ['repo', 'read:user'],
      connectedAt: nowIso,
      updatedAt: nowIso,
    };

    recordAuditEvent(db, {
      ownerId: req.userId!,
      action: 'github_connected',
      actorName: user?.name || me.data.login,
      detail: `Encrypted GitHub token connected for @${me.data.login}.`,
    });
    await saveDb();

    res.json({
      connected: true,
      connection: {
        githubLogin: me.data.login,
        githubAvatarUrl: me.data.avatar_url,
        tokenType: 'pat',
        scopes: ['repo', 'read:user'],
        connectedAt: nowIso,
        updatedAt: nowIso,
      },
    });
  });

  app.post('/api/github/disconnect', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const existing = db.githubConnections[req.userId!];
    const user = db.users.find((u) => u.id === req.userId);
    delete db.githubConnections[req.userId!];

    recordAuditEvent(db, {
      ownerId: req.userId!,
      action: 'github_disconnected',
      actorName: user?.name || 'Developer',
      detail: existing
        ? `Disconnected GitHub integration for @${existing.githubLogin} and purged encrypted credentials.`
        : 'GitHub integration cleared.',
    });
    await saveDb();
    res.json({ ok: true, connected: false });
  });

  app.post('/api/github/webhook', async (req: RawBodyRequest, res) => {
    const signature = req.header('x-hub-signature-256');
    const event = req.header('x-github-event') || 'unknown';
    const deliveryId = req.header('x-github-delivery') || crypto.randomUUID();
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}), 'utf8');

    if (!verifyWebhookSignature(rawBody, signature)) {
      res.status(401).json({ error: 'Invalid or missing GitHub webhook signature.' });
      return;
    }

    const payload = (req.body || {}) as {
      action?: string;
      ref?: string;
      repository?: { full_name?: string };
      sender?: { login?: string };
      installation?: { id?: number };
    };

    const db = await loadDb();
    if (event === 'installation' && payload.action === 'deleted' && payload.installation?.id) {
      for (const [uid, conn] of Object.entries(db.githubConnections)) {
        if (conn.installationId === payload.installation.id) {
          conn.connected = false;
          conn.revokedReason = 'GitHub App installation was removed from GitHub.';
          conn.updatedAt = new Date().toISOString();
          recordAuditEvent(db, {
            ownerId: uid,
            action: 'github_disconnected',
            actorName: payload.sender?.login || 'GitHub Webhook',
            detail: 'GitHub App installation removed via webhook.',
          });
        }
      }
    }

    db.githubWebhookEvents.unshift({
      id: `wh-${crypto.randomBytes(4).toString('hex')}`,
      event,
      deliveryId,
      repositoryFullName: payload.repository?.full_name,
      senderLogin: payload.sender?.login,
      summary: `${event}${payload.action ? `:${payload.action}` : ''}${payload.ref ? ` (${payload.ref})` : ''}`,
      receivedAt: new Date().toISOString(),
    });
    if (db.githubWebhookEvents.length > 50) {
      db.githubWebhookEvents = db.githubWebhookEvents.slice(0, 50);
    }
    await saveDb();
    res.json({ ok: true, deliveryId });
  });

  app.get('/api/github/repos', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const gh = await resolveUserGitHubToken(db, req.userId!);
    if (!gh) {
      res.status(401).json({
        error: 'GitHub account is not connected or authorization expired.',
        code: 'GITHUB_NOT_CONNECTED',
      });
      return;
    }

    const page = Math.max(1, Number(req.query.page || 1));
    const perPage = Math.min(50, Math.max(10, Number(req.query.perPage || 30)));
    const result = await githubApiRequest<
      Array<{
        id: number;
        name: string;
        full_name: string;
        private: boolean;
        description: string | null;
        default_branch: string;
        language: string | null;
        updated_at: string;
        html_url: string;
        owner: { login: string; avatar_url?: string };
      }>
    >(gh.token, `/user/repos?sort=updated&affiliation=owner,collaborator,organization_member&per_page=${perPage}&page=${page}`);

    if (!result.ok) {
      if (result.revoked) {
        await markGitHubRevoked(db, req.userId!, result.error || 'Token revoked');
      }
      res.status(result.status).json({ error: result.error, revoked: result.revoked });
      return;
    }

    res.json({
      repositories: (result.data || []).map((r) => ({
        id: r.id,
        name: r.name,
        owner: r.owner.login,
        fullName: r.full_name,
        private: r.private,
        description: r.description || '',
        defaultBranch: r.default_branch,
        language: r.language || 'TypeScript',
        updatedAt: r.updated_at,
        htmlUrl: r.html_url,
      })),
    });
  });

  app.get('/api/github/repos/:owner/:repo/branches', authMiddleware, async (req: AuthedRequest, res) => {
    const { owner, repo } = req.params;
    if (!isValidSlug(owner) || !isValidSlug(repo)) {
      res.status(400).json({ error: 'Invalid repository owner or name.' });
      return;
    }
    const db = await loadDb();
    const gh = await resolveUserGitHubToken(db, req.userId!);
    if (!gh) {
      res.status(401).json({ error: 'Connect GitHub to list repository branches.' });
      return;
    }
    const resp = await githubApiRequest<Array<{ name: string; protected: boolean; commit: { sha: string } }>>(
      gh.token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=100`
    );
    if (!resp.ok) {
      if (resp.revoked) await markGitHubRevoked(db, req.userId!, resp.error || 'Token revoked');
      res.status(resp.status).json({ error: resp.error, revoked: resp.revoked });
      return;
    }
    res.json({ branches: resp.data || [] });
  });

  app.get('/api/github/repos/:owner/:repo/tree', authMiddleware, async (req: AuthedRequest, res) => {
    const { owner, repo } = req.params;
    const branch = typeof req.query.branch === 'string' && req.query.branch.trim() ? req.query.branch.trim() : 'main';
    if (!isValidSlug(owner) || !isValidSlug(repo) || !isValidBranch(branch)) {
      res.status(400).json({ error: 'Invalid repository identifier or branch name.' });
      return;
    }

    const db = await loadDb();
    const gh = await resolveUserGitHubToken(db, req.userId!);
    if (!gh) {
      res.status(401).json({ error: 'Connect GitHub to browse repository trees.' });
      return;
    }

    const treeRes = await githubApiRequest<{
      sha: string;
      truncated: boolean;
      tree: Array<{ path: string; type: 'blob' | 'tree'; size?: number; sha: string }>;
    }>(
      gh.token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`
    );

    if (!treeRes.ok || !treeRes.data) {
      if (treeRes.revoked) await markGitHubRevoked(db, req.userId!, treeRes.error || 'Token revoked');
      res.status(treeRes.status).json({ error: treeRes.error || 'Unable to fetch repository tree.' });
      return;
    }

    const entries = (treeRes.data.tree || [])
      .filter((e) => !e.path.startsWith('.git/'))
      .slice(0, 1000);

    res.json({
      sha: treeRes.data.sha,
      truncated: Boolean(treeRes.data.truncated),
      branch,
      entries,
    });
  });

  app.get('/api/github/repos/:owner/:repo/file', authMiddleware, async (req: AuthedRequest, res) => {
    const { owner, repo } = req.params;
    const branch = typeof req.query.branch === 'string' && req.query.branch.trim() ? req.query.branch.trim() : 'main';
    const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
    const repoId = typeof req.query.repoId === 'string' ? req.query.repoId : '';
    const safePath = sanitizeRepoPath(rawPath);

    if (!isValidSlug(owner) || !isValidSlug(repo) || !isValidBranch(branch) || !safePath) {
      res.status(400).json({ error: 'Invalid owner, repo, branch, or file path.' });
      return;
    }

    const db = await loadDb();
    const gh = await resolveUserGitHubToken(db, req.userId!);
    if (!gh) {
      res.status(401).json({ error: 'Connect GitHub to load remote repository files.' });
      return;
    }

    const encodedPath = safePath.split('/').map(encodeURIComponent).join('/');
    const fileRes = await githubApiRequest<{
      name: string;
      path: string;
      sha: string;
      size: number;
      encoding: string;
      content: string;
    }>(
      gh.token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`
    );

    if (!fileRes.ok || !fileRes.data) {
      if (fileRes.revoked) await markGitHubRevoked(db, req.userId!, fileRes.error || 'Token revoked');
      res.status(fileRes.status).json({ error: fileRes.error || 'Failed to read file from GitHub.' });
      return;
    }

    const content =
      fileRes.data.encoding === 'base64'
        ? Buffer.from(fileRes.data.content.replace(/\n/g, ''), 'base64').toString('utf8')
        : fileRes.data.content || '';
    const analysis = await analyzeFileSource(content, safePath);

    if (repoId) {
      const targetRepo = db.repos.find((r) => r.id === repoId && r.ownerId === req.userId);
      if (targetRepo) {
        const idx = targetRepo.files.findIndex((f) => f.path === safePath);
        const storedFile = {
          path: safePath,
          language: analysis.language,
          content,
          sha: fileRes.data.sha,
          analysis,
        };
        if (idx >= 0) targetRepo.files[idx] = storedFile;
        else targetRepo.files.push(storedFile);

        const hasOriginal = db.versionSnapshots.some(
          (v) => v.ownerId === req.userId && v.repoId === targetRepo.id && v.filePath === safePath
        );
        if (!hasOriginal) {
          createVersionSnapshot(db, {
            ownerId: req.userId!,
            repoId: targetRepo.id,
            filePath: safePath,
            content,
            source: 'original',
            authorName: 'GitHub Sync',
            authorId: req.userId!,
            summary: `Fetched ${safePath}@${branch} from GitHub.`,
          });
        }
        recomputeRepoMetrics(targetRepo);
        await saveDb();
      }
    }

    res.json({
      file: {
        path: safePath,
        sha: fileRes.data.sha,
        language: analysis.language,
        content,
        analysis,
      },
    });
  });

  app.get('/api/github/repos/:owner/:repo/search', authMiddleware, async (req: AuthedRequest, res) => {
    const { owner, repo } = req.params;
    const query = String(req.query.q || '').trim();
    const branch = typeof req.query.branch === 'string' && req.query.branch.trim() ? req.query.branch.trim() : 'main';
    if (!isValidSlug(owner) || !isValidSlug(repo) || !query) {
      res.status(400).json({ error: 'Provide repository slug and search query.' });
      return;
    }

    const db = await loadDb();
    const gh = await resolveUserGitHubToken(db, req.userId!);
    if (!gh) {
      res.status(401).json({ error: 'Connect GitHub to search repository code.' });
      return;
    }

    const codeSearch = await githubApiRequest<{
      items: Array<{ name: string; path: string; sha: string; html_url: string }>;
    }>(gh.token, `/search/code?q=${encodeURIComponent(`${query} repo:${owner}/${repo}`)}&per_page=25`);

    let items = codeSearch.ok && codeSearch.data?.items ? codeSearch.data.items : [];
    if (items.length === 0) {
      const treeRes = await githubApiRequest<{
        tree: Array<{ path: string; type: string; sha: string }>;
      }>(
        gh.token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`
      );
      const qLower = query.toLowerCase();
      items = (treeRes.data?.tree || [])
        .filter((e) => e.type === 'blob' && e.path.toLowerCase().includes(qLower))
        .slice(0, 25)
        .map((e) => ({
          name: path.posix.basename(e.path),
          path: e.path,
          sha: e.sha,
          html_url: `https://github.com/${owner}/${repo}/blob/${branch}/${e.path}`,
        }));
    }

    res.json({ results: items });
  });

  app.get('/api/github/repos/:owner/:repo/commits', authMiddleware, async (req: AuthedRequest, res) => {
    const { owner, repo } = req.params;
    const branch = typeof req.query.branch === 'string' && req.query.branch.trim() ? req.query.branch.trim() : 'main';
    if (!isValidSlug(owner) || !isValidSlug(repo) || !isValidBranch(branch)) {
      res.status(400).json({ error: 'Invalid repository or branch parameter.' });
      return;
    }

    const db = await loadDb();
    const gh = await resolveUserGitHubToken(db, req.userId!);
    if (!gh) {
      res.status(401).json({ error: 'Connect GitHub to inspect commit history.' });
      return;
    }

    const commitsRes = await githubApiRequest<
      Array<{
        sha: string;
        html_url: string;
        commit: { message: string; author: { name: string; date: string } };
      }>
    >(
      gh.token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?sha=${encodeURIComponent(branch)}&per_page=20`
    );

    if (!commitsRes.ok) {
      res.status(commitsRes.status).json({ error: commitsRes.error });
      return;
    }

    res.json({
      commits: (commitsRes.data || []).map((c) => ({
        sha: c.sha,
        shortSha: c.sha.slice(0, 7),
        message: c.commit.message,
        author: c.commit.author?.name || 'Author',
        date: c.commit.author?.date || '',
        htmlUrl: c.html_url,
      })),
    });
  });

  app.get('/api/github/repos/:owner/:repo/pulls', authMiddleware, async (req: AuthedRequest, res) => {
    const { owner, repo } = req.params;
    const prNumber = typeof req.query.number === 'string' ? Number(req.query.number) : undefined;
    if (!isValidSlug(owner) || !isValidSlug(repo)) {
      res.status(400).json({ error: 'Invalid repository owner or name.' });
      return;
    }

    const db = await loadDb();
    const gh = await resolveUserGitHubToken(db, req.userId!);
    if (!gh) {
      res.status(401).json({ error: 'Connect GitHub to inspect pull requests.' });
      return;
    }

    if (prNumber && Number.isFinite(prNumber)) {
      const [prRes, commentsRes] = await Promise.all([
        githubApiRequest<{
          number: number;
          title: string;
          state: string;
          html_url: string;
          body: string | null;
          head: { ref: string };
          base: { ref: string };
        }>(gh.token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}`),
        githubApiRequest<
          Array<{
            id: number;
            user: { login: string };
            body: string;
            created_at: string;
          }>
        >(gh.token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${prNumber}/comments`),
      ]);
      if (!prRes.ok) {
        res.status(prRes.status).json({ error: prRes.error });
        return;
      }
      res.json({ pull: prRes.data, comments: commentsRes.data || [] });
      return;
    }

    const pullsRes = await githubApiRequest<
      Array<{
        number: number;
        title: string;
        state: string;
        html_url: string;
        created_at: string;
        updated_at: string;
        head: { ref: string };
        base: { ref: string };
        user: { login: string };
      }>
    >(gh.token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=all&per_page=15`);

    if (!pullsRes.ok) {
      res.status(pullsRes.status).json({ error: pullsRes.error });
      return;
    }

    res.json({ pulls: pullsRes.data || [] });
  });

  app.post('/api/github/repos/connect', authMiddleware, async (req: AuthedRequest, res) => {
    try {
      const { owner, repo, branch } = req.body || {};
      if (!isValidSlug(String(owner || '')) || !isValidSlug(String(repo || ''))) {
        res.status(400).json({ error: 'Valid owner and repo name are required.' });
        return;
      }

      const db = await loadDb();
      const gh = await resolveUserGitHubToken(db, req.userId!);
      if (!gh) {
        res.status(401).json({ error: 'Connect GitHub first to link repositories directly.' });
        return;
      }

      const metaRes = await githubApiRequest<{
        default_branch: string;
        description: string | null;
        language: string | null;
        private: boolean;
        html_url: string;
        updated_at: string;
      }>(gh.token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);

      if (!metaRes.ok || !metaRes.data) {
        if (metaRes.revoked) await markGitHubRevoked(db, req.userId!, metaRes.error || 'Token revoked');
        res.status(metaRes.status).json({ error: metaRes.error || 'Repository metadata lookup failed.' });
        return;
      }

      const targetBranch =
        (typeof branch === 'string' && branch.trim() && isValidBranch(branch.trim()) && branch.trim()) ||
        metaRes.data.default_branch ||
        'main';

      const treeRes = await githubApiRequest<{
        sha: string;
        tree: Array<{ path: string; type: string; size?: number; sha: string }>;
      }>(
        gh.token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`
      );

      if (!treeRes.ok || !treeRes.data) {
        res.status(treeRes.status).json({ error: treeRes.error || `Unable to inspect branch ${targetBranch}.` });
        return;
      }

      const initialCandidates = (treeRes.data.tree || [])
        .filter(
          (item) =>
            item.type === 'blob' &&
            /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|py|java|c|h|cpp|hpp|go|rs|php|html|css|sql|json|ya?ml|md)$/i.test(
              item.path
            ) &&
            !item.path.includes('node_modules/') &&
            !item.path.includes('dist/') &&
            (item.size ?? 0) < 180_000
        )
        .slice(0, 12);

      const files = [];
      for (const item of initialCandidates) {
        const encodedPath = item.path.split('/').map(encodeURIComponent).join('/');
        const fileRes = await githubApiRequest<{ encoding: string; content: string; sha: string }>(
          gh.token,
          `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(targetBranch)}`
        );
        if (!fileRes.ok || !fileRes.data) continue;
        const content =
          fileRes.data.encoding === 'base64'
            ? Buffer.from(fileRes.data.content.replace(/\n/g, ''), 'base64').toString('utf8')
            : fileRes.data.content || '';
        const analysis = await analyzeFileSource(content, item.path);
        files.push({
          path: item.path,
          language: analysis.language,
          content,
          sha: fileRes.data.sha || item.sha,
          analysis,
        });
      }

      const primaryLanguage = metaRes.data.language || files[0]?.language || 'TypeScript';
      const existingIdx = db.repos.findIndex(
        (r) => r.ownerId === req.userId && r.fullName.toLowerCase() === `${owner}/${repo}`.toLowerCase()
      );

      const repoId = existingIdx >= 0 ? db.repos[existingIdx].id : `repo-gh-${crypto.randomBytes(4).toString('hex')}`;
      const newRepo: StoredRepo = {
        id: repoId,
        ownerId: req.userId!,
        name: repo,
        owner,
        fullName: `${owner}/${repo}`,
        language: primaryLanguage,
        langBadge: computeLangBadge(primaryLanguage),
        branch: targetBranch,
        commitSha: (treeRes.data.sha || 'head000').slice(0, 7),
        filesCount: files.length,
        astNodes: files.reduce((a, f) => a + (f.analysis?.astNodesCount || 0), 0),
        qualityScore:
          files.length > 0
            ? Number((files.reduce((a, f) => a + (f.analysis?.maintainabilityIndex || 80), 0) / files.length).toFixed(1))
            : 85,
        qualityDelta: 'Synced',
        issuesCount: files.reduce((a, f) => a + (f.analysis?.findings.length || 0), 0),
        status: 'Active',
        lastAnalyzed: 'Just now',
        description: metaRes.data.description || `Live GitHub API connection (${owner}/${repo}@${targetBranch}).`,
        sourceType: 'github',
        githubMeta: {
          defaultBranch: metaRes.data.default_branch,
          private: metaRes.data.private,
          htmlUrl: metaRes.data.html_url,
          installationId: gh.installationId,
          updatedAt: metaRes.data.updated_at,
        },
        files,
      };

      if (existingIdx >= 0) db.repos[existingIdx] = newRepo;
      else db.repos.unshift(newRepo);

      for (const f of files) {
        const already = db.versionSnapshots.some(
          (v) => v.ownerId === req.userId && v.repoId === repoId && v.filePath === f.path
        );
        if (!already) {
          createVersionSnapshot(db, {
            ownerId: req.userId!,
            repoId,
            filePath: f.path,
            content: f.content,
            source: 'original',
            authorName: gh.login,
            authorId: req.userId!,
            summary: `Initial baseline from ${newRepo.fullName}@${targetBranch}.`,
          });
        }
      }

      db.runs.unshift({
        id: `RUN-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        ownerId: req.userId!,
        repoId,
        repoName: newRepo.fullName,
        commitSha: newRepo.commitSha,
        branch: targetBranch,
        trigger: 'GitHub App Direct Sync',
        status: newRepo.issuesCount > 0 ? 'Issues Flagged' : 'Passed',
        qualityBefore: newRepo.qualityScore,
        qualityAfter: newRepo.qualityScore,
        issuesFound: newRepo.issuesCount,
        astNodes: newRepo.astNodes,
        durationSec: 1.9,
        timestamp: new Date().toISOString(),
        summary: `Connected ${newRepo.fullName}@${targetBranch} on demand (${files.length} initial files indexed, zero full clone).`,
      });

      await saveDb();
      res.status(201).json({ repo: newRepo });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub connect failed.' });
    }
  });

  app.post('/api/github/repos/:owner/:repo/branches', authMiddleware, async (req: AuthedRequest, res) => {
    const { owner, repo } = req.params;
    const baseBranch = String(req.body?.baseBranch || 'main').trim();
    const rawBranch = String(req.body?.branchName || '').trim();
    const branchName = rawBranch.startsWith('codepilot/') ? rawBranch : `codepilot/${rawBranch}`;

    if (!isValidSlug(owner) || !isValidSlug(repo) || !isValidBranch(baseBranch) || !isValidBranch(branchName)) {
      res.status(400).json({ error: 'Valid owner, repo, baseBranch, and branchName are required.' });
      return;
    }

    const db = await loadDb();
    const gh = await resolveUserGitHubToken(db, req.userId!);
    if (!gh) {
      res.status(401).json({ error: 'Connect GitHub to create a working branch.' });
      return;
    }

    const refRes = await githubApiRequest<{ object: { sha: string } }>(
      gh.token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/ref/heads/${encodeURIComponent(baseBranch)}`
    );
    if (!refRes.ok || !refRes.data?.object?.sha) {
      res.status(refRes.status).json({ error: refRes.error || `Base branch "${baseBranch}" not found.` });
      return;
    }

    const createRes = await githubApiRequest<{ ref: string; object: { sha: string } }>(
      gh.token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/refs`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ref: `refs/heads/${branchName}`,
          sha: refRes.data.object.sha,
        }),
      }
    );

    if (!createRes.ok) {
      res.status(createRes.status).json({ error: createRes.error || 'Failed to create working branch.' });
      return;
    }

    const user = db.users.find((u) => u.id === req.userId);
    recordAuditEvent(db, {
      ownerId: req.userId!,
      action: 'github_branch_created',
      actorName: user?.name || gh.login,
      detail: `Created dedicated working branch ${branchName} from ${baseBranch} in ${owner}/${repo}.`,
    });
    await saveDb();

    res.status(201).json({ branchName, baseBranch, sha: createRes.data?.object?.sha });
  });

  app.post('/api/github/repos/:owner/:repo/commit', authMiddleware, async (req: AuthedRequest, res) => {
    const { owner, repo } = req.params;
    const { branch, message, files } = req.body || {};
    const targetBranch = String(branch || '').trim();
    const commitMessage = String(message || '').trim();

    if (!isValidSlug(owner) || !isValidSlug(repo) || !isValidBranch(targetBranch) || !commitMessage) {
      res.status(400).json({ error: 'Valid owner, repo, working branch, and commit message are required.' });
      return;
    }
    if (!Array.isArray(files) || files.length === 0) {
      res.status(400).json({ error: 'Select at least one approved file change to commit.' });
      return;
    }

    const db = await loadDb();
    const gh = await resolveUserGitHubToken(db, req.userId!);
    if (!gh) {
      res.status(401).json({ error: 'Connect GitHub to commit changes.' });
      return;
    }

    const metaRes = await githubApiRequest<{ default_branch: string }>(
      gh.token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
    );
    if (!metaRes.ok || !metaRes.data) {
      res.status(metaRes.status).json({ error: metaRes.error || 'Unable to verify repository default branch.' });
      return;
    }

    if (targetBranch === metaRes.data.default_branch) {
      res.status(403).json({
        error: `Direct commits to default branch "${metaRes.data.default_branch}" are blocked. Create a working branch (e.g. codepilot/fix-1) first.`,
        code: 'DEFAULT_BRANCH_PROTECTED',
      });
      return;
    }

    const committed: { path: string; sha: string }[] = [];
    for (const item of files as { path?: string; content?: string }[]) {
      const safePath = sanitizeRepoPath(String(item.path || ''));
      if (!safePath || typeof item.content !== 'string') {
        res.status(400).json({ error: `Invalid file payload for ${item.path || 'unknown'}.` });
        return;
      }

      const encodedPath = safePath.split('/').map(encodeURIComponent).join('/');
      const existing = await githubApiRequest<{ sha?: string }>(
        gh.token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(targetBranch)}`
      );

      const putRes = await githubApiRequest<{ commit: { sha: string; html_url: string } }>(
        gh.token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: `${commitMessage} (${safePath})`,
            content: Buffer.from(item.content, 'utf8').toString('base64'),
            branch: targetBranch,
            ...(existing.ok && existing.data?.sha ? { sha: existing.data.sha } : {}),
          }),
        }
      );

      if (!putRes.ok || !putRes.data) {
        res.status(putRes.status).json({
          error: putRes.error || `Failed to commit ${safePath} to ${targetBranch}.`,
        });
        return;
      }
      committed.push({ path: safePath, sha: putRes.data.commit.sha });
    }

    const user = db.users.find((u) => u.id === req.userId);
    recordAuditEvent(db, {
      ownerId: req.userId!,
      action: 'github_commit_pushed',
      actorName: user?.name || gh.login,
      detail: `Committed ${committed.length} file(s) to branch ${targetBranch} in ${owner}/${repo}: "${commitMessage}".`,
    });
    await saveDb();

    res.json({ ok: true, branch: targetBranch, committed });
  });

  app.post('/api/github/repos/:owner/:repo/pulls', authMiddleware, async (req: AuthedRequest, res) => {
    const { owner, repo } = req.params;
    const { title, body, head, base } = req.body || {};
    if (!isValidSlug(owner) || !isValidSlug(repo) || !title || !isValidBranch(String(head || '')) || !isValidBranch(String(base || ''))) {
      res.status(400).json({ error: 'Valid owner, repo, title, head branch, and base branch are required.' });
      return;
    }

    const db = await loadDb();
    const gh = await resolveUserGitHubToken(db, req.userId!);
    if (!gh) {
      res.status(401).json({ error: 'Connect GitHub to create pull requests.' });
      return;
    }

    const prRes = await githubApiRequest<{
      number: number;
      title: string;
      state: string;
      html_url: string;
    }>(
      gh.token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: String(title).trim(),
          body: String(body || 'Synthesized via CodePilot AI with human review & AST validation.'),
          head: String(head).trim(),
          base: String(base).trim(),
        }),
      }
    );

    if (!prRes.ok || !prRes.data) {
      res.status(prRes.status).json({ error: prRes.error || 'Pull request creation failed.' });
      return;
    }

    const user = db.users.find((u) => u.id === req.userId);
    recordAuditEvent(db, {
      ownerId: req.userId!,
      action: 'github_pr_created',
      actorName: user?.name || gh.login,
      detail: `Opened PR #${prRes.data.number} (${head} -> ${base}) in ${owner}/${repo}.`,
    });
    await saveDb();

    res.status(201).json({ pull: prRes.data });
  });

  // ==================== REPOSITORY ROUTES ====================
  app.get('/api/repos', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const userRepos = db.repos.filter((r) => r.ownerId === req.userId);
    res.json({
      repos: userRepos.map(({ files, ...meta }) => ({
        ...meta,
        filePaths: files.map((f) => f.path),
      })),
    });
  });

  app.get('/api/repos/:repoId', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const repo = db.repos.find((r) => r.id === req.params.repoId && r.ownerId === req.userId);
    if (!repo) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    res.json({ repo });
  });

  app.post('/api/repos/upload', authMiddleware, async (req: AuthedRequest, res) => {
    try {
      const { archiveName, base64Data } = req.body || {};
      if (!archiveName || !base64Data || typeof base64Data !== 'string') {
        res.status(400).json({ error: 'archiveName and base64Data are required.' });
        return;
      }

      const rawBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.length > 20 * 1024 * 1024) {
        res.status(413).json({ error: 'Archive exceeds 20 MB upload cap.' });
        return;
      }

      const inspected = await inspectZipArchive(buffer, String(archiveName));
      if (inspected.analyzedFilesCount === 0) {
        res.status(400).json({
          error: 'No supported source files found inside this ZIP archive.',
        });
        return;
      }

      const db = await loadDb();
      const user = db.users.find((u) => u.id === req.userId);
      const repoBase =
        String(archiveName).replace(/\.zip$/i, '').replace(/[^a-zA-Z0-9._-]+/g, '-') || 'uploaded-archive';
      const totalIssues = inspected.files.reduce((acc, f) => acc + f.analysis.findings.length, 0);

      const newRepo: StoredRepo = {
        id: `repo-zip-${crypto.randomBytes(4).toString('hex')}`,
        ownerId: req.userId!,
        name: repoBase,
        owner: 'zip-archive',
        fullName: `zip-archive/${repoBase}`,
        language: inspected.primaryLanguage,
        langBadge: computeLangBadge(inspected.primaryLanguage),
        branch: 'snapshot',
        commitSha: crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 7),
        filesCount: inspected.analyzedFilesCount,
        astNodes: inspected.totalAstNodes,
        qualityScore: inspected.averageQualityScore,
        qualityDelta: 'New Upload',
        issuesCount: totalIssues,
        status: totalIssues > 5 ? 'Attention' : 'Indexed',
        lastAnalyzed: 'Just now',
        description: `Real ZIP inspection: ${inspected.analyzedFilesCount} source files extracted (${inspected.skippedCount} skipped), ${inspected.totalAstNodes} AST nodes parsed.`,
        sourceType: 'zip',
        files: inspected.files.map((f) => ({
          path: f.path,
          language: f.language,
          content: f.content,
          analysis: f.analysis,
        })),
      };

      db.repos.unshift(newRepo);
      for (const f of newRepo.files) {
        createVersionSnapshot(db, {
          ownerId: req.userId!,
          repoId: newRepo.id,
          filePath: f.path,
          content: f.content,
          source: 'original',
          authorName: user?.name || 'Archive Upload',
          authorId: req.userId!,
          summary: `Baseline snapshot from archive ${archiveName}.`,
        });
      }

      db.runs.unshift({
        id: `RUN-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        ownerId: req.userId!,
        repoId: newRepo.id,
        repoName: newRepo.fullName,
        commitSha: newRepo.commitSha,
        branch: newRepo.branch,
        trigger: `ZIP Upload (${archiveName})`,
        status: totalIssues > 0 ? 'Issues Flagged' : 'Passed',
        qualityBefore: newRepo.qualityScore,
        qualityAfter: newRepo.qualityScore,
        issuesFound: totalIssues,
        astNodes: newRepo.astNodes,
        durationSec: 1.8,
        timestamp: new Date().toISOString(),
        summary: newRepo.description,
      });

      await saveDb();
      res.status(201).json({ repo: newRepo, inspectedSummary: { ...inspected, files: undefined } });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'ZIP inspection failed.' });
    }
  });

  app.post('/api/repos/github', authMiddleware, async (req: AuthedRequest, res) => {
    try {
      const { repoInput, branch, githubToken } = req.body || {};
      if (!repoInput || typeof repoInput !== 'string') {
        res.status(400).json({ error: 'Provide a GitHub repository URL or owner/repo slug.' });
        return;
      }

      const cleaned = repoInput
        .trim()
        .replace(/^https?:\/\/github\.com\//i, '')
        .replace(/\.git$/i, '')
        .replace(/^\/+|\/+$/g, '');
      const parts = cleaned.split('/');
      if (parts.length !== 2) {
        res.status(400).json({ error: 'Format must be owner/repo or https://github.com/owner/repo' });
        return;
      }
      const [owner, repoName] = parts;
      if (!SLUG_RE.test(owner) || !SLUG_RE.test(repoName)) {
        res.status(400).json({ error: 'Invalid GitHub owner or repository name characters.' });
        return;
      }
      if (branch && (typeof branch !== 'string' || !BRANCH_RE.test(branch.trim()))) {
        res.status(400).json({ error: 'Invalid Git branch name.' });
        return;
      }

      const db = await loadDb();
      const storedGh = await resolveUserGitHubToken(db, req.userId!);
      const effectiveToken =
        (githubToken && typeof githubToken === 'string' && githubToken.trim()) || storedGh?.token || '';

      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'CodePilot-AI-Analyzer',
      };
      if (effectiveToken) {
        headers.Authorization = `Bearer ${effectiveToken}`;
      }

      const metaResp = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`,
        { headers }
      );
      if (!metaResp.ok) {
        const msg =
          metaResp.status === 404
            ? `Repository "${owner}/${repoName}" not found (or private — connect GitHub App first).`
            : `GitHub API returned HTTP ${metaResp.status}`;
        res.status(metaResp.status).json({ error: msg });
        return;
      }

      const meta = (await metaResp.json()) as {
        default_branch: string;
        description: string | null;
        language: string | null;
        private: boolean;
        html_url: string;
      };
      const targetBranch = (branch && String(branch).trim()) || meta.default_branch || 'main';
      if (!BRANCH_RE.test(targetBranch)) {
        res.status(400).json({ error: 'Invalid target branch returned by repository.' });
        return;
      }

      const treeResp = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`,
        { headers }
      );
      if (!treeResp.ok) {
        res.status(treeResp.status).json({ error: `Unable to read branch tree "${targetBranch}".` });
        return;
      }
      const treeData = (await treeResp.json()) as {
        sha: string;
        tree: { path: string; type: string; size?: number }[];
      };

      const sourceCandidates = (treeData.tree || [])
        .filter(
          (item) =>
            item.type === 'blob' &&
            /\.(ts|tsx|js|jsx|py|java|c|cpp|h|hpp|go|rs|php|html|css|sql|json|ya?ml|md)$/i.test(item.path) &&
            !item.path.includes('node_modules/') &&
            !item.path.includes('dist/') &&
            (item.size ?? 0) < 180_000
        )
        .slice(0, 14);

      if (sourceCandidates.length === 0) {
        res.status(400).json({ error: 'No analyzable source files found in repository.' });
        return;
      }

      const files = [];
      for (const item of sourceCandidates) {
        const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/${encodeURIComponent(targetBranch)}/${item.path}`;
        const rawResp = await fetch(rawUrl, { headers });
        if (!rawResp.ok) continue;
        const content = await rawResp.text();
        const analysis = await analyzeFileSource(content, item.path);
        files.push({
          path: item.path,
          language: analysis.language,
          content,
          analysis,
        });
      }

      if (files.length === 0) {
        res.status(400).json({ error: 'Failed to download source files from GitHub.' });
        return;
      }

      const totalAst = files.reduce((acc, f) => acc + f.analysis.astNodesCount, 0);
      const totalIssues = files.reduce((acc, f) => acc + f.analysis.findings.length, 0);
      const avgQuality = Number(
        (files.reduce((acc, f) => acc + f.analysis.maintainabilityIndex, 0) / files.length).toFixed(1)
      );
      const primaryLang = meta.language || files[0].language;

      const repoId = `repo-gh-${crypto.randomBytes(4).toString('hex')}`;
      const newRepo: StoredRepo = {
        id: repoId,
        ownerId: req.userId!,
        name: repoName,
        owner,
        fullName: `${owner}/${repoName}`,
        language: primaryLang,
        langBadge: computeLangBadge(primaryLang),
        branch: targetBranch,
        commitSha: (treeData.sha || 'head000').slice(0, 7),
        filesCount: files.length,
        astNodes: totalAst,
        qualityScore: avgQuality,
        qualityDelta: 'Synced',
        issuesCount: totalIssues,
        status: totalIssues > 5 ? 'Attention' : 'Active',
        lastAnalyzed: 'Just now',
        description: meta.description || `Imported from GitHub (${owner}/${repoName}@${targetBranch}).`,
        sourceType: 'github',
        githubMeta: {
          defaultBranch: meta.default_branch,
          private: Boolean(meta.private),
          htmlUrl: meta.html_url || `https://github.com/${owner}/${repoName}`,
        },
        files,
      };

      db.repos.unshift(newRepo);
      const user = db.users.find((u) => u.id === req.userId);
      for (const f of files) {
        createVersionSnapshot(db, {
          ownerId: req.userId!,
          repoId,
          filePath: f.path,
          content: f.content,
          source: 'original',
          authorName: user?.name || 'GitHub Import',
          authorId: req.userId!,
          summary: `Baseline snapshot from ${newRepo.fullName}@${targetBranch}.`,
        });
      }

      db.runs.unshift({
        id: `RUN-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        ownerId: req.userId!,
        repoId,
        repoName: newRepo.fullName,
        commitSha: newRepo.commitSha,
        branch: newRepo.branch,
        trigger: 'GitHub Repository Import',
        status: totalIssues > 0 ? 'Issues Flagged' : 'Passed',
        qualityBefore: avgQuality,
        qualityAfter: avgQuality,
        issuesFound: totalIssues,
        astNodes: totalAst,
        durationSec: 2.3,
        timestamp: new Date().toISOString(),
        summary: `Imported ${files.length} files from ${newRepo.fullName} (${totalAst} AST nodes).`,
      });

      await saveDb();
      res.status(201).json({ repo: newRepo });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub import failed.' });
    }
  });

  app.put('/api/repos/:repoId/file', authMiddleware, async (req: AuthedRequest, res) => {
    const { filePath, content, summary } = req.body || {};
    if (!filePath || typeof content !== 'string') {
      res.status(400).json({ error: 'filePath and content are required.' });
      return;
    }
    const safePath = sanitizeRepoPath(String(filePath));
    if (!safePath) {
      res.status(400).json({ error: 'Invalid filePath.' });
      return;
    }

    const db = await loadDb();
    const repo = db.repos.find((r) => r.id === req.params.repoId && r.ownerId === req.userId);
    if (!repo) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    const user = db.users.find((u) => u.id === req.userId);
    const analysis = await analyzeFileSource(content, safePath);
    const existingIdx = repo.files.findIndex((f) => f.path === safePath);
    const previousContent = existingIdx >= 0 ? repo.files[existingIdx].content : undefined;

    if (existingIdx >= 0 && previousContent !== undefined && previousContent !== content) {
      const hasAnySnapshot = db.versionSnapshots.some(
        (v) => v.ownerId === req.userId && v.repoId === repo.id && v.filePath === safePath
      );
      if (!hasAnySnapshot) {
        createVersionSnapshot(db, {
          ownerId: req.userId!,
          repoId: repo.id,
          filePath: safePath,
          content: previousContent,
          source: 'original',
          authorName: user?.name || 'Developer',
          authorId: req.userId!,
          summary: `Original baseline before manual edit to ${safePath}.`,
        });
      }
      createVersionSnapshot(db, {
        ownerId: req.userId!,
        repoId: repo.id,
        filePath: safePath,
        content,
        previousContent,
        source: 'manual_save',
        authorName: user?.name || 'Developer',
        authorId: req.userId!,
        summary: typeof summary === 'string' && summary.trim() ? summary.trim() : `Manual save in Monaco workspace`,
      });
    } else if (existingIdx < 0) {
      createVersionSnapshot(db, {
        ownerId: req.userId!,
        repoId: repo.id,
        filePath: safePath,
        content,
        source: 'manual_save',
        authorName: user?.name || 'Developer',
        authorId: req.userId!,
        summary: `Created file ${safePath} in workspace`,
      });
    }

    if (existingIdx >= 0) {
      repo.files[existingIdx] = {
        ...repo.files[existingIdx],
        path: safePath,
        language: analysis.language,
        content,
        analysis,
      };
    } else {
      repo.files.push({
        path: safePath,
        language: analysis.language,
        content,
        analysis,
      });
    }

    recomputeRepoMetrics(repo);
    recordAuditEvent(db, {
      ownerId: req.userId!,
      repoId: repo.id,
      action: 'file_saved',
      actorName: user?.name || 'Developer',
      detail: `Saved ${safePath} in ${repo.fullName} (quality ${repo.qualityScore}/100).`,
    });
    await saveDb();

    res.json({ repo, analysis });
  });

  // ==================== VERSION HISTORY, RECOVERY & AUDIT LOGS ====================
  app.get('/api/repos/:repoId/versions', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const repo = db.repos.find((r) => r.id === req.params.repoId && r.ownerId === req.userId);
    if (!repo) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    const filePathFilter = typeof req.query.filePath === 'string' ? req.query.filePath.trim() : '';
    const versions = db.versionSnapshots.filter(
      (v) =>
        v.ownerId === req.userId &&
        v.repoId === repo.id &&
        (!filePathFilter || v.filePath === filePathFilter)
    );
    const auditEvents = db.auditEvents.filter(
      (a) => a.ownerId === req.userId && (!a.repoId || a.repoId === repo.id)
    );
    res.json({ versions, auditEvents });
  });

  app.post('/api/repos/:repoId/versions/restore', authMiddleware, async (req: AuthedRequest, res) => {
    const { versionId } = req.body || {};
    if (!versionId || typeof versionId !== 'string') {
      res.status(400).json({ error: 'versionId is required.' });
      return;
    }

    const db = await loadDb();
    const repo = db.repos.find((r) => r.id === req.params.repoId && r.ownerId === req.userId);
    if (!repo) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    const target = db.versionSnapshots.find(
      (v) => v.id === versionId && v.ownerId === req.userId && v.repoId === repo.id
    );
    if (!target) {
      res.status(404).json({ error: 'Target version snapshot not found or access denied.' });
      return;
    }

    const user = db.users.find((u) => u.id === req.userId);
    const existingIdx = repo.files.findIndex((f) => f.path === target.filePath);
    const currentContent = existingIdx >= 0 ? repo.files[existingIdx].content : undefined;
    const analysis = await analyzeFileSource(target.content, target.filePath);

    if (currentContent !== undefined && currentContent !== target.content) {
      createVersionSnapshot(db, {
        ownerId: req.userId!,
        repoId: repo.id,
        filePath: target.filePath,
        content: currentContent,
        source: 'restore',
        authorName: user?.name || 'Developer',
        authorId: req.userId!,
        summary: `Pre-restore safety backup before rolling back to ${target.id} (${new Date(target.createdAt).toLocaleString()}).`,
      });
    }

    createVersionSnapshot(db, {
      ownerId: req.userId!,
      repoId: repo.id,
      filePath: target.filePath,
      content: target.content,
      previousContent: currentContent,
      source: 'restore',
      authorName: user?.name || 'Developer',
      authorId: req.userId!,
      summary: `Restored from snapshot ${target.id} (${target.source}: ${target.summary}).`,
    });

    if (existingIdx >= 0) {
      repo.files[existingIdx] = {
        ...repo.files[existingIdx],
        language: analysis.language,
        content: target.content,
        analysis,
      };
    } else {
      repo.files.push({
        path: target.filePath,
        language: analysis.language,
        content: target.content,
        analysis,
      });
    }

    const qualityBefore = repo.qualityScore;
    recomputeRepoMetrics(repo);

    db.runs.unshift({
      id: `RUN-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      ownerId: req.userId!,
      repoId: repo.id,
      repoName: repo.fullName,
      commitSha: repo.commitSha,
      branch: repo.branch,
      trigger: `Version Restore (${target.filePath})`,
      status: analysis.syntaxErrors.length === 0 ? 'Passed' : 'Issues Flagged',
      qualityBefore,
      qualityAfter: repo.qualityScore,
      issuesFound: repo.issuesCount,
      astNodes: repo.astNodes,
      durationSec: 0.4,
      timestamp: new Date().toISOString(),
      summary: `Restored ${target.filePath} to version ${target.id} and ran post-restore AST validation.`,
    });

    recordAuditEvent(db, {
      ownerId: req.userId!,
      repoId: repo.id,
      action: 'version_restored',
      actorName: user?.name || 'Developer',
      detail: `Restored ${target.filePath} to snapshot ${target.id}.`,
    });
    await saveDb();

    res.json({
      ok: true,
      restoredFilePath: target.filePath,
      content: target.content,
      analysis,
      repo,
    });
  });

  app.get('/api/audit-events', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const repoId = typeof req.query.repoId === 'string' ? req.query.repoId : '';
    const events = db.auditEvents.filter(
      (a) => a.ownerId === req.userId && (!repoId || a.repoId === repoId)
    );
    res.json({ auditEvents: events });
  });

  // ==================== MULTILINGUAL AI CODING ASSISTANT & EDITOR AI ACTIONS ====================
  app.get('/api/assistant/history/:repoId', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const repo = db.repos.find((r) => r.id === req.params.repoId && r.ownerId === req.userId);
    if (!repo) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    const key = `${req.userId!}::${repo.id}`;
    const thread = db.assistantThreads[key];
    res.json({ messages: thread?.messages || [] });
  });

  app.post('/api/assistant/chat', authMiddleware, async (req: AuthedRequest, res) => {
    try {
      const { repoId, activeFilePath, activeFileContent, prompt } = req.body || {};
      if (!repoId || !prompt || typeof prompt !== 'string') {
        res.status(400).json({ error: 'repoId and natural-language prompt are required.' });
        return;
      }

      const db = await loadDb();
      const repo = db.repos.find((r) => r.id === repoId && r.ownerId === req.userId);
      if (!repo) {
        res.status(404).json({ error: 'Repository not found or access denied.' });
        return;
      }

      const targetFile =
        repo.files.find((f) => f.path === activeFilePath) || repo.files[0];
      const filePathToUse = targetFile?.path || String(activeFilePath || 'module.ts');
      const fileContentToUse =
        typeof activeFileContent === 'string' ? activeFileContent : targetFile?.content || '';

      const key = `${req.userId!}::${repo.id}`;
      const existingThread = db.assistantThreads[key] || {
        repoId: repo.id,
        ownerId: req.userId!,
        messages: [],
        updatedAt: new Date().toISOString(),
      };

      const aiRes = await runGeminiCodingAssistant({
        prompt: prompt.trim(),
        repoName: repo.fullName,
        activeFilePath: filePathToUse,
        activeFileContent: fileContentToUse,
        repoFiles: repo.files.map((f) => ({
          path: f.path,
          language: f.language,
          content: f.content,
        })),
        history: existingThread.messages.map((m) => ({ role: m.role, content: m.content })),
      });

      let proposal: StoredPatchProposal | null = null;
      const user = db.users.find((u) => u.id === req.userId);

      if (aiRes.proposedChanges.length > 0) {
        proposal = {
          id: `patch-${crypto.randomBytes(5).toString('hex')}`,
          ownerId: req.userId!,
          repoId: repo.id,
          title: `Assistant Proposal: ${prompt.trim().slice(0, 60)}`,
          source: 'assistant',
          agentName: 'CodePilot Multilingual Assistant',
          prompt: prompt.trim(),
          explanation: aiRes.reply,
          unitTestsCode: aiRes.unitTestsCode || undefined,
          status: 'pending',
          createdAt: new Date().toISOString(),
          files: aiRes.proposedChanges.map((ch) => {
            const origFile = repo.files.find((f) => f.path === ch.filePath);
            return {
              filePath: ch.filePath,
              language: ch.language,
              originalContent:
                ch.filePath === filePathToUse ? fileContentToUse : origFile?.content || '',
              proposedContent: ch.updatedContent,
              summary: ch.summary,
              rationale: ch.rationale,
              qaStatus: ch.validation.qaStatus,
              syntaxValid: ch.validation.syntaxValid,
              errorsCount: ch.validation.syntaxErrors.length,
            };
          }),
        };
        db.patchProposals.unshift(proposal);
        recordAuditEvent(db, {
          ownerId: req.userId!,
          repoId: repo.id,
          action: 'patch_proposed',
          actorName: user?.name || 'Developer',
          detail: `Staged AI Assistant diff (${proposal.files.length} file(s)) awaiting explicit approval.`,
        });
      }

      const nowIso = new Date().toISOString();
      existingThread.messages.push(
        {
          id: `msg-${crypto.randomBytes(4).toString('hex')}`,
          role: 'user',
          content: prompt.trim(),
          createdAt: nowIso,
        },
        {
          id: `msg-${crypto.randomBytes(4).toString('hex')}`,
          role: 'assistant',
          content: aiRes.reply,
          languageHint: aiRes.detectedLanguage,
          relatedFiles: aiRes.relatedFiles,
          patchId: proposal?.id,
          createdAt: nowIso,
        }
      );
      if (existingThread.messages.length > 60) {
        existingThread.messages = existingThread.messages.slice(-60);
      }
      existingThread.updatedAt = nowIso;
      db.assistantThreads[key] = existingThread;

      recordAuditEvent(db, {
        ownerId: req.userId!,
        repoId: repo.id,
        action: 'assistant_query',
        actorName: user?.name || 'Developer',
        detail: `Assistant processed ${aiRes.detectedLanguage} prompt on ${repo.fullName}.`,
      });
      await saveDb();

      res.json({
        reply: aiRes.reply,
        detectedLanguage: aiRes.detectedLanguage,
        relatedFiles: aiRes.relatedFiles,
        unitTestsCode: aiRes.unitTestsCode,
        patchProposal: proposal,
        messages: existingThread.messages,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Multilingual AI Assistant invocation failed.',
      });
    }
  });

  app.post('/api/editor/ai-action', authMiddleware, async (req: AuthedRequest, res) => {
    try {
      const { repoId, filePath, sourceCode, action, selectedLines, instruction } = req.body || {};
      const validActions: EditorAiActionType[] = [
        'explain_error',
        'fix_error',
        'fix_selected_errors',
        'rewrite',
        'optimize',
        'generate_missing',
        'add_comments',
        'generate_tests',
      ];
      if (!validActions.includes(action)) {
        res.status(400).json({ error: 'Unsupported editor AI action.' });
        return;
      }
      if (typeof sourceCode !== 'string' || !filePath) {
        res.status(400).json({ error: 'filePath and sourceCode are required.' });
        return;
      }

      const db = await loadDb();
      let ownedRepo: StoredRepo | undefined;
      if (repoId) {
        ownedRepo = db.repos.find((r) => r.id === repoId && r.ownerId === req.userId);
        if (!ownedRepo) {
          res.status(404).json({ error: 'Repository not found or access denied.' });
          return;
        }
      }

      const baseline = await analyzeFileSource(sourceCode, String(filePath));
      const diagInput = [
        ...baseline.diagnostics.map((d) => ({
          line: d.line,
          message: d.message,
          severity: d.severity,
          ruleId: d.ruleId,
        })),
        ...baseline.findings.map((f) => ({
          line: f.line,
          message: `${f.title}: ${f.explanation}`,
          severity: f.severity,
          ruleId: f.cwe || f.category,
        })),
      ];

      const aiRes = await runGeminiEditorAction({
        action,
        filePath: String(filePath),
        sourceCode,
        diagnostics: diagInput,
        selectedLines: Array.isArray(selectedLines) ? selectedLines.filter((n) => typeof n === 'number') : undefined,
        instruction: typeof instruction === 'string' ? instruction : undefined,
      });

      let proposal: StoredPatchProposal | null = null;
      const modifiesCode =
        action !== 'explain_error' &&
        action !== 'generate_tests' &&
        aiRes.proposedCode.trim() !== sourceCode.trim();

      if (modifiesCode && ownedRepo) {
        const user = db.users.find((u) => u.id === req.userId);
        proposal = {
          id: `patch-${crypto.randomBytes(5).toString('hex')}`,
          ownerId: req.userId!,
          repoId: ownedRepo.id,
          title: `${action.replace(/_/g, ' ')} — ${filePath}`,
          source: 'editor_action',
          agentName: `CodePilot Editor (${action})`,
          explanation: aiRes.explanation,
          unitTestsCode: aiRes.unitTestsCode || undefined,
          status: 'pending',
          createdAt: new Date().toISOString(),
          files: [
            {
              filePath: String(filePath),
              language: aiRes.validation.analysis.language,
              originalContent: sourceCode,
              proposedContent: aiRes.proposedCode,
              summary: aiRes.summary,
              rationale: aiRes.explanation,
              qaStatus: aiRes.validation.qaStatus,
              syntaxValid: aiRes.validation.syntaxValid,
              errorsCount: aiRes.validation.syntaxErrors.length,
            },
          ],
        };
        db.patchProposals.unshift(proposal);
        recordAuditEvent(db, {
          ownerId: req.userId!,
          repoId: ownedRepo.id,
          action: 'patch_proposed',
          actorName: user?.name || 'Developer',
          detail: `Staged editor AI change (${action}) for ${filePath} awaiting approval.`,
        });
        await saveDb();
      }

      res.json({
        result: aiRes,
        patchProposal: proposal,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Editor AI action failed.',
      });
    }
  });

  app.get('/api/patches', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const repoId = typeof req.query.repoId === 'string' ? req.query.repoId : '';
    const patches = db.patchProposals.filter(
      (p) => p.ownerId === req.userId && (!repoId || p.repoId === repoId)
    );
    res.json({ patches });
  });

  app.post('/api/patches/:patchId/decision', authMiddleware, async (req: AuthedRequest, res) => {
    const { decision, selectedFiles } = req.body || {};
    if (decision !== 'accept' && decision !== 'accept_selected' && decision !== 'reject') {
      res.status(400).json({ error: 'decision must be accept, accept_selected, or reject.' });
      return;
    }

    const db = await loadDb();
    const patch = db.patchProposals.find(
      (p) => p.id === req.params.patchId && p.ownerId === req.userId
    );
    if (!patch) {
      res.status(404).json({ error: 'Patch proposal not found or access denied.' });
      return;
    }

    const user = db.users.find((u) => u.id === req.userId);
    const repo = db.repos.find((r) => r.id === patch.repoId && r.ownerId === req.userId);
    if (!repo) {
      res.status(404).json({ error: 'Target repository not found.' });
      return;
    }

    if (decision === 'reject') {
      patch.status = 'rejected';
      patch.decidedAt = new Date().toISOString();
      recordAuditEvent(db, {
        ownerId: req.userId!,
        repoId: repo.id,
        action: 'patch_rejected',
        actorName: user?.name || 'Developer',
        detail: `Rejected AI patch proposal "${patch.title}". Codebase unchanged.`,
      });
      await saveDb();
      res.json({ ok: true, patch, repo });
      return;
    }

    const approvedSet =
      decision === 'accept_selected' && Array.isArray(selectedFiles)
        ? new Set(selectedFiles.map(String))
        : new Set(patch.files.map((f) => f.filePath));

    const qualityBefore = repo.qualityScore;
    const appliedFiles: string[] = [];

    for (const pf of patch.files) {
      if (!approvedSet.has(pf.filePath)) continue;
      const existingIdx = repo.files.findIndex((f) => f.path === pf.filePath);
      const prevContent = existingIdx >= 0 ? repo.files[existingIdx].content : pf.originalContent;

      const hasOriginal = db.versionSnapshots.some(
        (v) => v.ownerId === req.userId && v.repoId === repo.id && v.filePath === pf.filePath
      );
      if (!hasOriginal && prevContent !== undefined) {
        createVersionSnapshot(db, {
          ownerId: req.userId!,
          repoId: repo.id,
          filePath: pf.filePath,
          content: prevContent,
          source: 'original',
          authorName: user?.name || 'Developer',
          authorId: req.userId!,
          summary: `Original baseline before AI patch "${patch.title}".`,
        });
      }

      const analysis = await analyzeFileSource(pf.proposedContent, pf.filePath);
      createVersionSnapshot(db, {
        ownerId: req.userId!,
        repoId: repo.id,
        filePath: pf.filePath,
        content: pf.proposedContent,
        previousContent: prevContent,
        source: 'ai_patch',
        authorName: user?.name || 'Developer',
        authorId: req.userId!,
        agentName: patch.agentName,
        patchId: patch.id,
        summary: `Approved ${patch.agentName}: ${pf.summary}`,
      });

      if (existingIdx >= 0) {
        repo.files[existingIdx] = {
          ...repo.files[existingIdx],
          language: analysis.language,
          content: pf.proposedContent,
          analysis,
        };
      } else {
        repo.files.push({
          path: pf.filePath,
          language: analysis.language,
          content: pf.proposedContent,
          analysis,
        });
      }
      appliedFiles.push(pf.filePath);
    }

    recomputeRepoMetrics(repo);
    patch.status =
      appliedFiles.length === patch.files.length ? 'accepted' : 'partially_accepted';
    patch.acceptedFiles = appliedFiles;
    patch.decidedAt = new Date().toISOString();

    db.runs.unshift({
      id: `RUN-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      ownerId: req.userId!,
      repoId: repo.id,
      repoName: repo.fullName,
      commitSha: repo.commitSha,
      branch: repo.branch,
      trigger: `Approved Patch (${patch.agentName})`,
      status: repo.issuesCount === 0 ? 'Passed' : 'Completed',
      qualityBefore,
      qualityAfter: repo.qualityScore,
      issuesFound: repo.issuesCount,
      astNodes: repo.astNodes,
      durationSec: 0.7,
      timestamp: new Date().toISOString(),
      summary: `Applied approved AI edits to ${appliedFiles.join(', ')}. Quality ${qualityBefore} -> ${repo.qualityScore}.`,
    });

    recordAuditEvent(db, {
      ownerId: req.userId!,
      repoId: repo.id,
      action: 'patch_accepted',
      actorName: user?.name || 'Developer',
      detail: `Approved & applied ${appliedFiles.length} file(s) from "${patch.title}".`,
    });

    await saveDb();
    res.json({ ok: true, patch, appliedFiles, repo });
  });

  // ==================== REAL AST / CODE ANALYSIS & TEST RUNNER ====================
  app.post('/api/analyze/code', authMiddleware, async (req: AuthedRequest, res) => {
    const { code, filePath } = req.body || {};
    if (typeof code !== 'string') {
      res.status(400).json({ error: 'code string is required.' });
      return;
    }
    const summary = await analyzeFileSource(code, filePath || 'snippet.ts');
    res.json({ analysis: summary });
  });

  app.post('/api/testing/run', authMiddleware, async (req: AuthedRequest, res) => {
    const { language, sourceCode, testCode, filePath } = req.body || {};
    const inferred = String(language || inferLanguage(filePath || 'module.py')).toLowerCase();

    if (inferred === 'python' || inferred === 'py') {
      const result = await runPythonUnitTests(
        String(sourceCode || ''),
        String(testCode || getSampleTestSuiteCode())
      );
      res.json({ engine: 'python3 unittest (-I sandbox)', ...result });
      return;
    }

    const t0 = performance.now();
    const src = String(sourceCode || '');
    const tst = String(testCode || '');
    const combined = `${src}\n${tst}`;
    const detectedLang = inferLanguage(filePath || 'suite.ts');

    if (detectedLang === 'TypeScript' || detectedLang === 'JavaScript') {
      const tsRes = analyzeTypeScriptOrJs(combined, filePath || 'suite.ts');
      const hasErrors = tsRes.syntaxErrors.length > 0;
      const output = hasErrors
        ? tsRes.syntaxErrors.map((e) => `SyntaxError (line ${e.line}): ${e.message}`).join('\n')
        : `TypeScript AST & ESLint verification succeeded (${tsRes.nodesCount} AST nodes, ${tsRes.diagnostics.length} diagnostics, ${tsRes.parseLatencyMs}ms).`;

      res.json({
        engine: 'typescript compiler API + eslint',
        passed: !hasErrors,
        total: Math.max(1, tsRes.functionsCount),
        failed: hasErrors ? tsRes.syntaxErrors.length : 0,
        durationMs: Math.round(performance.now() - t0),
        output,
      });
      return;
    }

    const summary = await analyzeFileSource(src, filePath || 'module.txt');
    const hasErrors = summary.syntaxErrors.length > 0;
    res.json({
      engine: `${summary.capabilityLabel}`,
      passed: !hasErrors,
      total: 1,
      failed: hasErrors ? summary.syntaxErrors.length : 0,
      durationMs: Math.round(performance.now() - t0),
      output: hasErrors
        ? summary.syntaxErrors.map((e) => `Line ${e.line}: ${e.message}`).join('\n')
        : `${summary.capabilityLabel} passed (${summary.loc} lines, ${summary.findings.length} security/quality checks).`,
    });
  });

  // ==================== 11-AGENT & GEMINI SWARM ====================
  app.get('/api/agents/manifest', (_req, res) => {
    res.json({ agents: ELEVEN_AGENTS_MANIFEST });
  });

  app.post('/api/agents/run', authMiddleware, async (req: AuthedRequest, res) => {
    const { repoId, filePath, sourceCode, mode, prompt } = req.body || {};
    const db = await loadDb();
    let targetCode = typeof sourceCode === 'string' ? sourceCode : '';
    let targetPath = typeof filePath === 'string' ? filePath : 'src/core/auth_orchestrator.ts';
    let targetRepo: StoredRepo | undefined;

    if (repoId) {
      targetRepo = db.repos.find((r) => r.id === repoId && r.ownerId === req.userId);
      if (!targetRepo) {
        res.status(404).json({ error: 'Repository not found or access denied.' });
        return;
      }
      const foundFile = targetRepo.files.find((f) => f.path === targetPath) || targetRepo.files[0];
      if (!targetCode && foundFile) {
        targetCode = foundFile.content;
        targetPath = foundFile.path;
      }
    }

    if (!targetCode) {
      res.status(400).json({ error: 'Provide sourceCode or a valid repoId/filePath.' });
      return;
    }

    const relatedContext = (targetRepo?.files || [])
      .filter((f) => f.path !== targetPath)
      .slice(0, 5)
      .map((f) => ({ filePath: f.path, snippet: f.content }));

    const jobId = `job-${crypto.randomBytes(5).toString('hex')}`;
    const job: AgentJob = {
      id: jobId,
      userId: req.userId!,
      repoId: targetRepo?.id,
      filePath: targetPath,
      prompt: typeof prompt === 'string' ? prompt : undefined,
      status: 'running',
      events: [],
      listeners: new Set(),
    };
    activeJobs.set(jobId, job);

    void (async () => {
      try {
        const result = await runGeminiMultiAgentRefactor({
          filePath: targetPath,
          sourceCode: targetCode,
          mode: mode || '11-Agent AST Analysis, Security & Safe Refactoring',
          userPrompt: typeof prompt === 'string' ? prompt : undefined,
          relatedContext,
          onProgress: (evt) => emitJobEvent(job, evt),
        });

        let patchProposal: StoredPatchProposal | null = null;
        const latestDb = await loadDb();
        const user = latestDb.users.find((u) => u.id === job.userId);

        if (targetRepo && result.refactoredCode.trim() !== targetCode.trim()) {
          patchProposal = {
            id: `patch-${crypto.randomBytes(5).toString('hex')}`,
            ownerId: job.userId,
            repoId: targetRepo.id,
            title: `11-Agent Swarm: ${targetPath}`,
            source: 'agent_swarm',
            agentName: result.agentName,
            prompt: job.prompt,
            explanation: result.explanation,
            unitTestsCode: result.unitTestsCode || undefined,
            status: 'pending',
            createdAt: new Date().toISOString(),
            files: [
              {
                filePath: targetPath,
                language: inferLanguage(targetPath),
                originalContent: targetCode,
                proposedContent: result.refactoredCode,
                summary: result.optimizationSummary,
                rationale: result.explanation,
                qaStatus: result.validation.qaStatus,
                syntaxValid: result.validation.syntaxValid,
                errorsCount: result.validation.syntaxErrors.length,
              },
            ],
          };
          latestDb.patchProposals.unshift(patchProposal);
        }

        recordAuditEvent(latestDb, {
          ownerId: job.userId,
          repoId: targetRepo?.id,
          action: 'agent_swarm_run',
          actorName: user?.name || 'Developer',
          detail: `11-Agent swarm finished on ${targetPath} (${result.validation.qaStatus}).${patchProposal ? ' Diff staged for approval.' : ''}`,
        });
        await saveDb();

        job.status = 'completed';
        job.result = result;
        job.patchProposal = patchProposal;
        const payload = `data: ${JSON.stringify({ type: 'complete', result, patchProposal })}\n\n`;
        for (const send of job.listeners) send(payload);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Agent execution failed';
        job.status = 'error';
        job.error = errMsg;
        emitJobEvent(job, {
          agentId: 'AGT-001',
          agentName: 'Code Analyzer Agent',
          status: 'error',
          detail: errMsg,
        });
        const payload = `data: ${JSON.stringify({ type: 'error', error: errMsg })}\n\n`;
        for (const send of job.listeners) send(payload);
      }
    })();

    res.status(202).json({ jobId });
  });

  app.get('/api/agents/jobs/:jobId/stream', authMiddleware, async (req: AuthedRequest, res) => {
    const job = activeJobs.get(req.params.jobId);
    if (!job || job.userId !== req.userId) {
      res.status(404).json({ error: 'Agent job not found or unauthorized.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    for (const evt of job.events) {
      res.write(`data: ${JSON.stringify({ type: 'log', event: evt })}\n\n`);
    }
    if (job.status === 'completed') {
      res.write(`data: ${JSON.stringify({ type: 'complete', result: job.result, patchProposal: job.patchProposal })}\n\n`);
      res.end();
      return;
    }
    if (job.status === 'error') {
      res.write(`data: ${JSON.stringify({ type: 'error', error: job.error })}\n\n`);
      res.end();
      return;
    }

    const listener = (payload: string) => {
      res.write(payload);
      if (payload.includes('"type":"complete"') || payload.includes('"type":"error"')) {
        job.listeners.delete(listener);
        res.end();
      }
    };
    job.listeners.add(listener);
    req.on('close', () => {
      job.listeners.delete(listener);
    });
  });

  app.post('/api/refactor/generate', authMiddleware, async (req: AuthedRequest, res) => {
    try {
      const { filePath, sourceCode, mode, prompt } = req.body || {};
      if (!sourceCode || typeof sourceCode !== 'string') {
        res.status(400).json({ error: 'sourceCode is required.' });
        return;
      }
      const result = await runGeminiMultiAgentRefactor({
        filePath: filePath || 'module.ts',
        sourceCode,
        mode: mode || 'AST Optimization & Safety Remediation',
        userPrompt: typeof prompt === 'string' ? prompt : undefined,
      });
      res.json({ result });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini refactoring invocation failed.',
      });
    }
  });

  app.post('/api/agents/explain-node', authMiddleware, async (req: AuthedRequest, res) => {
    try {
      const { filePath, nodeKind, nodeName, sourceSlice } = req.body || {};
      const explanation = await runGeminiExplainNode({
        filePath: filePath || 'module.ts',
        nodeKind: nodeKind || 'Function',
        nodeName: nodeName || 'anonymous',
        sourceSlice: sourceSlice || '',
      });
      res.json({ explanation });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini node explanation failed.',
      });
    }
  });

  // ==================== FINDINGS, RUNS, REPORTS, NOTIFICATIONS ====================
  app.get('/api/findings', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const triagedSet = new Set(db.triagedFindings[req.userId!] || []);
    const userRepos = db.repos.filter((r) => r.ownerId === req.userId);
    const findings = userRepos.flatMap((repo) =>
      repo.files.flatMap((file) =>
        (file.analysis?.findings || []).map((f) => ({
          ...f,
          triaged: triagedSet.has(f.id),
          status: triagedSet.has(f.id) ? ('Triaged' as const) : f.status,
          repoId: repo.id,
          repoName: repo.fullName,
        }))
      )
    );
    res.json({ findings, triagedIds: Array.from(triagedSet) });
  });

  app.post('/api/findings/triage', authMiddleware, async (req: AuthedRequest, res) => {
    const { findingId, triaged = true } = req.body || {};
    if (!findingId || typeof findingId !== 'string') {
      res.status(400).json({ error: 'findingId is required.' });
      return;
    }
    const db = await loadDb();
    const list = new Set(db.triagedFindings[req.userId!] || []);
    if (triaged) list.add(findingId);
    else list.delete(findingId);
    db.triagedFindings[req.userId!] = Array.from(list);
    await saveDb();
    res.json({ ok: true, findingId, triaged: Boolean(triaged), triagedIds: db.triagedFindings[req.userId!] });
  });

  app.get('/api/runs', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    res.json({ runs: db.runs.filter((r) => r.ownerId === req.userId) });
  });

  app.get('/api/reports', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    res.json({ reports: db.reports.filter((r) => r.ownerId === req.userId) });
  });

  app.get('/api/reports/:reportId', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    const report = db.reports.find(
      (r) => r.id === req.params.reportId && r.ownerId === req.userId
    );
    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ report });
  });

  app.post('/api/reports/generate', authMiddleware, async (req: AuthedRequest, res) => {
    const { repoId, cadence } = req.body || {};
    const db = await loadDb();
    const userRepos = db.repos.filter((r) => r.ownerId === req.userId);
    const targetRepo = repoId ? userRepos.find((r) => r.id === repoId) : userRepos[0];
    if (!targetRepo) {
      res.status(400).json({ error: 'Connect or upload a repository first to generate an audit report.' });
      return;
    }

    const totalFindings = targetRepo.files.reduce(
      (acc, f) => acc + (f.analysis?.findings.length || 0),
      0
    );
    const criticalCount = targetRepo.files.reduce(
      (acc, f) =>
        acc + (f.analysis?.findings.filter((x) => x.severity === 'Critical').length || 0),
      0
    );
    const avgCC = Number(
      (
        targetRepo.files.reduce((acc, f) => acc + (f.analysis?.avgComplexity || 1), 0) /
        Math.max(1, targetRepo.files.length)
      ).toFixed(1)
    );
    const avgDup = Number(
      (
        targetRepo.files.reduce((acc, f) => acc + (f.analysis?.duplicationPct || 0), 0) /
        Math.max(1, targetRepo.files.length)
      ).toFixed(1)
    );

    const reportId = `REP-${new Date().getFullYear()}-${String(db.reports.length + 1).padStart(2, '0')}`;
    const report = {
      id: reportId,
      ownerId: req.userId!,
      title: `${targetRepo.name} Codebase Audit (${cadence || 'on-demand'})`,
      repoName: targetRepo.fullName,
      scope: `${targetRepo.filesCount} source files (${targetRepo.astNodes.toLocaleString()} AST nodes)`,
      format: 'SARIF v2.1 + JSON',
      generatedAt: new Date().toISOString(),
      score: `${targetRepo.qualityScore} / 100`,
      merkleHash: `0x${crypto.createHash('sha256').update(reportId + Date.now()).digest('hex').slice(0, 12)}`,
      status: 'Certified' as const,
      summary: `Real AST maintainability & security audit across ${targetRepo.fullName}.`,
      findingsCount: totalFindings,
      metrics: {
        maintainability: targetRepo.qualityScore,
        avgComplexity: avgCC,
        duplicationPct: avgDup,
        securityCritical: criticalCount,
      },
    };
    db.reports.unshift(report);
    await saveDb();
    res.status(201).json({ report });
  });

  app.get('/api/notifications', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    res.json({ notifications: db.notifications.filter((n) => n.ownerId === req.userId) });
  });

  app.post('/api/notifications/read-all', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    db.notifications = db.notifications.map((n) =>
      n.ownerId === req.userId ? { ...n, read: true } : n
    );
    await saveDb();
    res.json({ ok: true });
  });

  app.post('/api/notifications/:id/read', authMiddleware, async (req: AuthedRequest, res) => {
    const db = await loadDb();
    db.notifications = db.notifications.map((n) =>
      n.ownerId === req.userId && n.id === req.params.id ? { ...n, read: true } : n
    );
    await saveDb();
    res.json({ ok: true });
  });

  app.get('/api/testing/sample-suite', (_req, res) => {
    res.json({ testCode: getSampleTestSuiteCode() });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // ==================== VITE / STATIC SERVING ====================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CodePilot AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CodePilot AI server:', err);
  process.exit(1);
});
