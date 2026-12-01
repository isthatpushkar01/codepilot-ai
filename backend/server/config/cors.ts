import type { NextFunction, Request, Response } from 'express';

const AI_STUDIO_PREVIEW_ORIGINS = [
  'https://ais-dev-suxef2l2pu4mni5ceqtfyw-882415848569.asia-southeast1.run.app',
  'https://ais-pre-suxef2l2pu4mni5ceqtfyw-882415848569.asia-southeast1.run.app',
];

export function normalizeOrigin(raw: string | undefined): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed === 'MY_APP_URL') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getAllowedOrigins(): string[] {
  const origins = new Set<string>();

  if (process.env.NODE_ENV !== 'production') {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:5173');
  }

  for (const previewOrigin of AI_STUDIO_PREVIEW_ORIGINS) {
    origins.add(previewOrigin);
  }

  const singleVars = [
    process.env.FRONTEND_URL,
    process.env.APP_URL,
    process.env.BETTER_AUTH_URL,
    process.env.RENDER_EXTERNAL_URL,
  ];
  for (const val of singleVars) {
    const normalized = normalizeOrigin(val);
    if (normalized) origins.add(normalized);
  }

  const csvRaw = [process.env.CORS_ORIGIN, process.env.CORS_ORIGINS]
    .filter(Boolean)
    .join(',');
  const csvOrigins = csvRaw
    .split(',')
    .map((item) => normalizeOrigin(item))
    .filter((item): item is string => Boolean(item));

  for (const item of csvOrigins) {
    origins.add(item);
  }

  return Array.from(origins);
}

function getRequestSelfOrigin(req: Request): string | null {
  const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim();
  const host = forwardedHost || req.get('host');
  if (!host) return null;
  const forwardedProto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const proto = forwardedProto || req.protocol || 'http';
  return normalizeOrigin(`${proto}://${host}`);
}

export function isOriginAllowed(originHeader: string | undefined, req: Request): boolean {
  if (!originHeader) return true;
  const origin = normalizeOrigin(originHeader);
  if (!origin) return false;

  const selfOrigin = getRequestSelfOrigin(req);
  if (selfOrigin && origin === selfOrigin) return true;

  return getAllowedOrigins().includes(origin);
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function corsMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Vary', 'Origin');

  const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  if (rawOrigin) {
    const normalized = normalizeOrigin(rawOrigin);
    const allowed = isOriginAllowed(rawOrigin, req);

    if (!allowed || !normalized) {
      const hasBearer =
        typeof req.headers.authorization === 'string' &&
        req.headers.authorization.startsWith('Bearer ');
      if (req.method === 'OPTIONS' || (MUTATING_METHODS.has(req.method) && !hasBearer)) {
        res.status(403).json({ error: 'Cross-origin request rejected by CORS policy.' });
        return;
      }
      next();
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', normalized);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    res.setHeader('Access-Control-Expose-Headers', 'set-auth-token');
    res.setHeader('Access-Control-Max-Age', '86400');
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
}
