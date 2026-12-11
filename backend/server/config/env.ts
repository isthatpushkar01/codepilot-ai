export interface StartupEnvValidationReport {
  ok: boolean;
  nodeEnv: string;
  prismaVersionNote: string;
  database: {
    configured: boolean;
    pooledOrValidUri: boolean;
    sslEnforced: boolean;
    directUrlConfigured: boolean;
    directUrlRequired: boolean;
    missingRequired: string[];
    warnings: string[];
  };
  gemini: {
    configured: boolean;
    model: string;
    warnings: string[];
  };
  auth: {
    secretConfigured: boolean;
    usingEphemeralFallback: boolean;
    baseUrlConfigured: boolean;
    warnings: string[];
  };
  email: {
    configured: boolean;
    provider: 'resend' | 'smtp' | 'unconfigured';
    warnings: string[];
  };
  objectStorage: {
    configured: boolean;
    provider: 's3_compatible' | 'local_server';
    warnings: string[];
  };
  cors: {
    frontendUrlConfigured: boolean;
    corsOriginsConfigured: boolean;
    warnings: string[];
  };
  missingRequired: string[];
  warnings: string[];
}

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

const DEPRECATED_GEMINI_MODEL_PREFIXES = [
  'gemini-1.0',
  'gemini-1.5',
  'gemini-2.0',
  'gemini-pro',
  'text-bison',
  'chat-bison',
];

function readEnv(name: string): string {
  return (process.env[name] || '').trim();
}

function isPlaceholder(val: string, placeholders: string[]): boolean {
  return !val || placeholders.includes(val);
}

export function isGeminiApiKeyConfigured(): boolean {
  const key = readEnv('GEMINI_API_KEY');
  return Boolean(key) && key !== 'MY_GEMINI_API_KEY';
}

export function getConfiguredGeminiModel(): string {
  return readEnv('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL;
}

export function isDeprecatedGeminiModel(model: string): boolean {
  const normalized = model.trim().toLowerCase();
  return DEPRECATED_GEMINI_MODEL_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

export function validateStartupEnvironment(): StartupEnvValidationReport {
  const warnings: string[] = [];
  const missingRequired: string[] = [];

  // 1. Neon PostgreSQL (DATABASE_URL + optional DIRECT_URL for Prisma 7.10.1)
  const rawDbUrl = readEnv('DATABASE_URL');
  const rawDirectUrl = readEnv('DIRECT_URL');
  const dbWarnings: string[] = [];
  const dbMissing: string[] = [];
  let dbConfigured = false;
  let sslEnforced = false;

  if (!rawDbUrl) {
    dbMissing.push('DATABASE_URL');
    missingRequired.push('DATABASE_URL');
    dbWarnings.push('DATABASE_URL is not set. Configure Neon PostgreSQL DATABASE_URL in Settings > Secrets or .env.');
  } else if (!/^postgres(ql)?:\/\//i.test(rawDbUrl)) {
    dbWarnings.push('DATABASE_URL does not use a valid postgresql:// or postgres:// scheme.');
  } else {
    try {
      const parsed = new URL(rawDbUrl);
      const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      const sslMode = parsed.searchParams.get('sslmode') || '';
      dbConfigured = Boolean(parsed.hostname);
      sslEnforced = isLocal || sslMode === 'require' || sslMode === 'verify-full' || sslMode === 'verify-ca';
      if (!isLocal && !sslMode) {
        dbWarnings.push('DATABASE_URL is missing sslmode=require; server pool enforces TLS automatically.');
      }
    } catch {
      dbWarnings.push('DATABASE_URL could not be parsed as a valid PostgreSQL connection URI.');
    }
  }

  let directUrlConfigured = false;
  if (rawDirectUrl) {
    if (!/^postgres(ql)?:\/\//i.test(rawDirectUrl)) {
      dbWarnings.push('DIRECT_URL is set but does not use a valid postgresql:// or postgres:// scheme.');
    } else {
      try {
        const parsedDirect = new URL(rawDirectUrl);
        directUrlConfigured = Boolean(parsedDirect.hostname);
      } catch {
        dbWarnings.push('DIRECT_URL could not be parsed as a valid PostgreSQL connection URI.');
      }
    }
  }
  warnings.push(...dbWarnings);

  // 2. Gemini API Key & Model
  const geminiWarnings: string[] = [];
  const geminiConfigured = isGeminiApiKeyConfigured();
  const geminiModel = getConfiguredGeminiModel();
  if (!geminiConfigured) {
    geminiWarnings.push('GEMINI_API_KEY is not set; AI generation, debugging, refactoring, and multi-agent endpoints will require a valid key.');
  }
  if (isDeprecatedGeminiModel(geminiModel)) {
    geminiWarnings.push(`GEMINI_MODEL="${geminiModel}" uses a deprecated model family. Switch to ${DEFAULT_GEMINI_MODEL} or another supported Gemini 4 model.`);
  }
  warnings.push(...geminiWarnings);

  // 3. Better Auth Secret & App URLs
  const authWarnings: string[] = [];
  const authSecret = readEnv('BETTER_AUTH_SECRET');
  const secretConfigured = authSecret.length >= 16;
  const nodeEnv = readEnv('NODE_ENV') || 'development';
  if (!authSecret) {
    authWarnings.push(
      nodeEnv === 'production'
        ? 'BETTER_AUTH_SECRET is not set in production; set a persistent >=32-char secret so user sessions survive restarts.'
        : 'BETTER_AUTH_SECRET is not set; using an ephemeral in-memory secret for this process.'
    );
  } else if (authSecret.length < 32) {
    authWarnings.push('BETTER_AUTH_SECRET is shorter than the recommended 32 characters.');
  }

  const appUrl = readEnv('APP_URL');
  const betterAuthUrl = readEnv('BETTER_AUTH_URL');
  const renderExternalUrl = readEnv('RENDER_EXTERNAL_URL');
  let baseUrlConfigured = false;
  for (const [varName, val] of [
    ['APP_URL', appUrl],
    ['BETTER_AUTH_URL', betterAuthUrl],
    ['RENDER_EXTERNAL_URL', renderExternalUrl],
  ] as const) {
    if (!isPlaceholder(val, ['MY_APP_URL'])) {
      if (!/^https?:\/\//i.test(val)) {
        authWarnings.push(`${varName} is set but is not a valid http:// or https:// URL.`);
      } else {
        baseUrlConfigured = true;
      }
    }
  }
  warnings.push(...authWarnings);

  // 3b. Cross-Origin Frontend & CORS Origins (for split Render Static Site <-> Web Service)
  const corsWarnings: string[] = [];
  const frontendUrl = readEnv('FRONTEND_URL');
  const corsOriginsRaw = [readEnv('CORS_ORIGIN'), readEnv('CORS_ORIGINS')]
    .filter(Boolean)
    .join(',');
  let frontendUrlConfigured = false;
  let corsOriginsConfigured = false;

  if (frontendUrl && !isPlaceholder(frontendUrl, ['MY_APP_URL'])) {
    try {
      const parsed = new URL(frontendUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        corsWarnings.push('FRONTEND_URL must start with http:// or https://.');
      } else {
        frontendUrlConfigured = true;
      }
    } catch {
      corsWarnings.push('FRONTEND_URL is not a valid URL.');
    }
  }

  if (corsOriginsRaw) {
    const entries = corsOriginsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    let validCount = 0;
    for (const entry of entries) {
      try {
        const parsed = new URL(entry);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          validCount++;
        } else {
          corsWarnings.push('CORS_ORIGINS contains an entry without http:// or https:// scheme.');
        }
      } catch {
        corsWarnings.push('CORS_ORIGINS contains a malformed origin URL.');
      }
    }
    corsOriginsConfigured = validCount > 0;
  }
  warnings.push(...corsWarnings);

  // 4. Transactional Email (Resend or SMTP)
  const emailWarnings: string[] = [];
  const resendKey = readEnv('RESEND_API_KEY');
  const smtpHost = readEnv('SMTP_HOST');
  const smtpPortRaw = readEnv('SMTP_PORT');
  const smtpUser = readEnv('SMTP_USER');
  const smtpPass = readEnv('SMTP_PASS');

  if (smtpPortRaw && (!Number.isInteger(Number(smtpPortRaw)) || Number(smtpPortRaw) <= 0)) {
    emailWarnings.push('SMTP_PORT must be a positive integer (default 587).');
  }

  const anySmtpSet = Boolean(smtpHost || smtpUser || smtpPass);
  const fullSmtpSet = Boolean(smtpHost && smtpUser && smtpPass);
  if (anySmtpSet && !fullSmtpSet) {
    const missingSmtp = [
      !smtpHost ? 'SMTP_HOST' : '',
      !smtpUser ? 'SMTP_USER' : '',
      !smtpPass ? 'SMTP_PASS' : '',
    ].filter(Boolean);
    emailWarnings.push(`Partial SMTP configuration detected; missing ${missingSmtp.join(', ')}.`);
  }

  const emailProvider: 'resend' | 'smtp' | 'unconfigured' = resendKey
    ? 'resend'
    : fullSmtpSet
      ? 'smtp'
      : 'unconfigured';
  if (emailProvider === 'unconfigured') {
    emailWarnings.push('Neither RESEND_API_KEY nor SMTP_* credentials are configured; email verification/reset dispatch is disabled.');
  }
  warnings.push(...emailWarnings);

  // 5. Object Storage (S3 / R2 / MinIO compatible)
  const storageWarnings: string[] = [];
  const objEndpoint = readEnv('OBJECT_STORAGE_ENDPOINT');
  const objBucket = readEnv('OBJECT_STORAGE_BUCKET');
  const objAccessKey = readEnv('OBJECT_STORAGE_ACCESS_KEY_ID');
  const objSecretKey = readEnv('OBJECT_STORAGE_SECRET_ACCESS_KEY');

  const anyStorageSet = Boolean(objEndpoint || objBucket || objAccessKey || objSecretKey);
  const fullStorageSet = Boolean(objEndpoint && objBucket && objAccessKey && objSecretKey);
  if (anyStorageSet && !fullStorageSet) {
    const missingStorage = [
      !objEndpoint ? 'OBJECT_STORAGE_ENDPOINT' : '',
      !objBucket ? 'OBJECT_STORAGE_BUCKET' : '',
      !objAccessKey ? 'OBJECT_STORAGE_ACCESS_KEY_ID' : '',
      !objSecretKey ? 'OBJECT_STORAGE_SECRET_ACCESS_KEY' : '',
    ].filter(Boolean);
    storageWarnings.push(`Partial OBJECT_STORAGE_* configuration detected; missing ${missingStorage.join(', ')}. Falling back to local storage.`);
  }
  warnings.push(...storageWarnings);

  return {
    ok: dbConfigured && missingRequired.length === 0,
    nodeEnv,
    prismaVersionNote:
      'Prisma 7.10.1 uses DATABASE_URL for pooled runtime connections and optional DIRECT_URL for direct CLI migrations via prisma.config.ts.',
    database: {
      configured: dbConfigured,
      pooledOrValidUri: dbConfigured,
      sslEnforced,
      directUrlConfigured,
      directUrlRequired: false,
      missingRequired: dbMissing,
      warnings: dbWarnings,
    },
    gemini: {
      configured: geminiConfigured,
      model: geminiModel,
      warnings: geminiWarnings,
    },
    auth: {
      secretConfigured,
      usingEphemeralFallback: !secretConfigured,
      baseUrlConfigured,
      warnings: authWarnings,
    },
    email: {
      configured: emailProvider !== 'unconfigured',
      provider: emailProvider,
      warnings: emailWarnings,
    },
    objectStorage: {
      configured: fullStorageSet,
      provider: fullStorageSet ? 's3_compatible' : 'local_server',
      warnings: storageWarnings,
    },
    cors: {
      frontendUrlConfigured,
      corsOriginsConfigured,
      warnings: corsWarnings,
    },
    missingRequired,
    warnings,
  };
}

export function logStartupEnvironmentReport(report: StartupEnvValidationReport): void {
  const statusSummary = [
    `DATABASE_URL=${report.database.configured ? 'configured' : 'MISSING'}`,
    `GEMINI_API_KEY=${report.gemini.configured ? 'configured' : 'unset'}`,
    `GEMINI_MODEL=${report.gemini.model}`,
    `BETTER_AUTH_SECRET=${report.auth.secretConfigured ? 'configured' : 'ephemeral-dev'}`,
    `EMAIL=${report.email.provider}`,
    `STORAGE=${report.objectStorage.provider}`,
    `FRONTEND_URL=${report.cors.frontendUrlConfigured ? 'configured' : 'unset'}`,
  ].join(' | ');

  console.log(`[Env Validation] ${statusSummary}`);

  if (report.missingRequired.length > 0) {
    console.warn(
      `[Env Validation] Missing required variable(s): ${report.missingRequired.join(', ')}`
    );
  }
  for (const warning of report.warnings) {
    console.warn(`[Env Validation] Notice: ${warning}`);
  }
}
