import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface ObjectStorageStatus {
  permanentStorageConfigured: boolean;
  provider: 's3_compatible' | 'local_server';
  bucket?: string;
  endpoint?: string;
  notice: string;
}

export interface StoredObjectMeta {
  reference: string;
  provider: 's3_compatible' | 'local_server';
  permanentStorageConfigured: boolean;
  sizeBytes: number;
  checksumSha256: string;
}

const LOCAL_OBJECT_ROOT = path.resolve(process.cwd(), '.codepilot-storage', 'objects');

interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

function getS3Config(): S3Config | null {
  const endpoint = (process.env.OBJECT_STORAGE_ENDPOINT || '').trim().replace(/\/+$/, '');
  const bucket = (process.env.OBJECT_STORAGE_BUCKET || '').trim();
  const accessKeyId = (process.env.OBJECT_STORAGE_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.OBJECT_STORAGE_SECRET_ACCESS_KEY || '').trim();
  const region = (process.env.OBJECT_STORAGE_REGION || 'auto').trim();

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }
  return { endpoint, region, bucket, accessKeyId, secretAccessKey };
}

export function getObjectStorageStatus(): ObjectStorageStatus {
  const s3 = getS3Config();
  if (s3) {
    return {
      permanentStorageConfigured: true,
      provider: 's3_compatible',
      bucket: s3.bucket,
      endpoint: s3.endpoint,
      notice: `S3-compatible object storage active (${s3.bucket}). Source files are stored outside PostgreSQL.`,
    };
  }
  return {
    permanentStorageConfigured: false,
    provider: 'local_server',
    notice:
      'External Object Storage (S3/R2) secrets are not configured; files are stored outside PostgreSQL on local server storage (.codepilot-storage/objects).',
  };
}

function sanitizeObjectKey(key: string): string {
  const rawSegments = key.replace(/\\/g, '/').replace(/^\/+/, '').split('/');
  if (rawSegments.some((seg) => seg === '..') || key.includes('\0')) {
    throw new Error('Invalid object storage key (path traversal rejected).');
  }
  const cleaned = rawSegments.filter((seg) => seg && seg !== '.').join('/');
  if (!cleaned) {
    throw new Error('Invalid object storage key.');
  }
  return cleaned;
}

function resolveConfinedLocalPath(objectKey: string): string {
  const safeKey = sanitizeObjectKey(objectKey);
  const fullPath = path.resolve(LOCAL_OBJECT_ROOT, safeKey);
  if (!fullPath.startsWith(LOCAL_OBJECT_ROOT + path.sep) && fullPath !== LOCAL_OBJECT_ROOT) {
    throw new Error('Object storage path traversal rejected.');
  }
  return fullPath;
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function signS3Request(
  cfg: S3Config,
  method: 'PUT' | 'GET' | 'DELETE',
  objectKey: string,
  payloadHash: string
): { url: string; headers: Record<string, string> } {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const encodedKey = sanitizeObjectKey(objectKey)
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  const targetUrl = new URL(`${cfg.endpoint}/${encodeURIComponent(cfg.bucket)}/${encodedKey}`);
  const canonicalUri = targetUrl.pathname;
  const host = targetUrl.host;

  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  return {
    url: targetUrl.toString(),
    headers: {
      Host: host,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

export async function putObject(
  objectKey: string,
  content: Buffer | string,
  mimeType = 'text/plain; charset=utf-8'
): Promise<StoredObjectMeta> {
  const safeKey = sanitizeObjectKey(objectKey);
  const buf = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
  const checksumSha256 = sha256Hex(buf);
  const s3 = getS3Config();

  if (s3) {
    const signed = signS3Request(s3, 'PUT', safeKey, checksumSha256);
    const resp = await fetch(signed.url, {
      method: 'PUT',
      headers: {
        ...signed.headers,
        'Content-Type': mimeType,
      },
      body: new Uint8Array(buf),
    });
    if (!resp.ok) {
      throw new Error(`Object storage PUT failed (HTTP ${resp.status}).`);
    }
    return {
      reference: `s3://${s3.bucket}/${safeKey}`,
      provider: 's3_compatible',
      permanentStorageConfigured: true,
      sizeBytes: buf.length,
      checksumSha256,
    };
  }

  const localPath = resolveConfinedLocalPath(safeKey);
  await fs.promises.mkdir(path.dirname(localPath), { recursive: true });
  await fs.promises.writeFile(localPath, buf);
  return {
    reference: `local://${safeKey}`,
    provider: 'local_server',
    permanentStorageConfigured: false,
    sizeBytes: buf.length,
    checksumSha256,
  };
}

export async function getObjectBuffer(reference: string): Promise<Buffer> {
  if (reference.startsWith('s3://')) {
    const s3 = getS3Config();
    if (!s3) {
      throw new Error('Object storage S3 credentials are missing for reading remote artifact.');
    }
    const withoutScheme = reference.slice(5);
    const slashIdx = withoutScheme.indexOf('/');
    const key = slashIdx >= 0 ? withoutScheme.slice(slashIdx + 1) : withoutScheme;
    const signed = signS3Request(s3, 'GET', key, sha256Hex(''));
    const resp = await fetch(signed.url, { method: 'GET', headers: signed.headers });
    if (!resp.ok) {
      throw new Error(`Object storage GET failed (HTTP ${resp.status}).`);
    }
    return Buffer.from(await resp.arrayBuffer());
  }

  const key = reference.startsWith('local://') ? reference.slice(8) : reference;
  const localPath = resolveConfinedLocalPath(key);
  return fs.promises.readFile(localPath);
}

export async function getObjectText(reference: string): Promise<string> {
  const buf = await getObjectBuffer(reference);
  return buf.toString('utf8');
}

export async function deleteObject(reference: string): Promise<void> {
  if (reference.startsWith('s3://')) {
    const s3 = getS3Config();
    if (!s3) return;
    const withoutScheme = reference.slice(5);
    const slashIdx = withoutScheme.indexOf('/');
    const key = slashIdx >= 0 ? withoutScheme.slice(slashIdx + 1) : withoutScheme;
    const signed = signS3Request(s3, 'DELETE', key, sha256Hex(''));
    await fetch(signed.url, { method: 'DELETE', headers: signed.headers }).catch(() => {});
    return;
  }

  const key = reference.startsWith('local://') ? reference.slice(8) : reference;
  const localPath = resolveConfinedLocalPath(key);
  await fs.promises.rm(localPath, { force: true }).catch(() => {});
}

export async function deleteObjectPrefix(prefixKey: string): Promise<void> {
  const safePrefix = sanitizeObjectKey(prefixKey);
  const localDir = resolveConfinedLocalPath(safePrefix);
  await fs.promises.rm(localDir, { recursive: true, force: true }).catch(() => {});
}
