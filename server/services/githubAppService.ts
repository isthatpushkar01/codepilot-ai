import crypto from 'crypto';

const GITHUB_API_BASE = 'https://api.github.com';
const SLUG_RE = /^[a-zA-Z0-9._-]+$/;
const BRANCH_RE = /^[a-zA-Z0-9._/-]+$/;

// Ephemeral fallback key only when GITHUB_TOKEN_ENCRYPTION_KEY is not configured in Secrets.
const RUNTIME_FALLBACK_KEY = crypto.randomBytes(32);

function getEncryptionKey(): Buffer {
  const configured = process.env.GITHUB_TOKEN_ENCRYPTION_KEY?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  return RUNTIME_FALLBACK_KEY;
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(ciphertext: string): string | null {
  try {
    const parts = ciphertext.split(':');
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const data = Buffer.from(parts[2], 'base64');
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function getGitHubAppConfig() {
  const appSlug = (process.env.GITHUB_APP_SLUG || '').trim();
  const appId = (process.env.GITHUB_APP_ID || '').trim();
  const clientId = (process.env.GITHUB_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GITHUB_CLIENT_SECRET || '').trim();
  const privateKey = (process.env.GITHUB_APP_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  const webhookSecret = (process.env.GITHUB_WEBHOOK_SECRET || '').trim();

  return {
    appSlug,
    appId,
    clientId,
    clientSecret,
    privateKey,
    webhookSecret,
    oauthConfigured: Boolean(clientId && clientSecret),
    appJwtConfigured: Boolean(appId && privateKey),
    webhookConfigured: Boolean(webhookSecret),
  };
}

export function resolveAppBaseUrl(reqOrigin?: string): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl;
  }
  if (reqOrigin && /^https?:\/\//i.test(reqOrigin)) {
    return reqOrigin.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function createGitHubAppJwt(): string | null {
  const cfg = getGitHubAppConfig();
  if (!cfg.appId || !cfg.privateKey) return null;
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iat: now - 60,
      exp: now + 540,
      iss: cfg.appId,
    })
  ).toString('base64url');
  const signingInput = `${header}.${payload}`;
  const sig = crypto.sign('RSA-SHA256', Buffer.from(signingInput), cfg.privateKey).toString('base64url');
  return `${signingInput}.${sig}`;
}

export async function mintInstallationAccessToken(installationId: number): Promise<string | null> {
  const jwt = createGitHubAppJwt();
  if (!jwt) return null;
  const resp = await fetch(`${GITHUB_API_BASE}/app/installations/${installationId}/access_tokens`, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${jwt}`,
      'User-Agent': 'CodePilot-AI-GitHubApp',
    },
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as { token?: string };
  return data.token || null;
}

export function isValidSlug(value: string): boolean {
  return Boolean(value && SLUG_RE.test(value) && value !== '.' && value !== '..');
}

export function isValidBranch(value: string): boolean {
  return Boolean(
    value &&
      BRANCH_RE.test(value) &&
      !value.includes('..') &&
      !value.startsWith('/') &&
      !value.endsWith('/')
  );
}

export function sanitizeRepoPath(filePath: string): string | null {
  const cleaned = (filePath || '').trim().replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..') || cleaned.includes('\\') || /\0/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined): boolean {
  const { webhookSecret } = getGitHubAppConfig();
  if (!webhookSecret || !signatureHeader) return false;
  if (!signatureHeader.startsWith('sha256=')) return false;
  const expected = `sha256=${crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex')}`;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signatureHeader, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function githubApiRequest<T>(
  token: string,
  path: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data?: T; error?: string; revoked?: boolean }> {
  const url = path.startsWith('https://') ? path : `${GITHUB_API_BASE}${path}`;
  const resp = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'CodePilot-AI-Platform',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers || {}),
    },
  });

  if (resp.status === 401) {
    return {
      ok: false,
      status: 401,
      revoked: true,
      error: 'GitHub authorization expired or was revoked. Please reconnect GitHub.',
    };
  }

  const text = await resp.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { message: text };
  }

  if (!resp.ok) {
    const errObj = parsed as { message?: string };
    return {
      ok: false,
      status: resp.status,
      error: errObj?.message || `GitHub API error (HTTP ${resp.status})`,
    };
  }

  return { ok: true, status: resp.status, data: parsed as T };
}

export interface GitHubOAuthStateRecord {
  userId: string;
  mode: 'oauth' | 'install';
  createdAt: number;
}

const oauthStates = new Map<string, GitHubOAuthStateRecord>();

export function issueOAuthState(userId: string, mode: 'oauth' | 'install' = 'oauth'): string {
  const now = Date.now();
  for (const [k, v] of oauthStates.entries()) {
    if (now - v.createdAt > 15 * 60 * 1000) oauthStates.delete(k);
  }
  const state = crypto.randomBytes(24).toString('hex');
  oauthStates.set(state, { userId, mode, createdAt: now });
  return state;
}

export function consumeOAuthState(state: string): GitHubOAuthStateRecord | null {
  const rec = oauthStates.get(state);
  if (!rec) return null;
  oauthStates.delete(state);
  if (Date.now() - rec.createdAt > 15 * 60 * 1000) return null;
  return rec;
}
