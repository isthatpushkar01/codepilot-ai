import AdmZip from 'adm-zip';
import crypto from 'crypto';
import path from 'path';
import { analyzeFileSource, type FileAnalysisSummary } from '../analyzers/metricsCalculator.js';

export const UPLOAD_LIMITS = {
  MAX_FILE_BYTES: 2 * 1024 * 1024, // 2 MB per file
  MAX_TOTAL_BYTES: 25 * 1024 * 1024, // 25 MB per upload
  MAX_FILES: 500,
  MAX_ZIP_ENTRIES: 1500,
  MAX_COMPRESSION_RATIO: 100,
} as const;

export const ALLOWED_DEV_EXTENSIONS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.mjs', '.cjs',
  '.py', '.java', '.c', '.cpp', '.cc', '.cxx', '.h', '.hpp', '.hh',
  '.go', '.rs', '.php',
  '.html', '.htm', '.css', '.scss', '.less',
  '.json', '.yml', '.yaml', '.md', '.mdx', '.txt', '.sql',
]);

export const ALLOWED_EXACT_FILENAMES = new Set([
  'package.json',
  'requirements.txt',
  'pyproject.toml',
  'tsconfig.json',
  'vite.config.ts',
  'readme.md',
  'dockerfile',
  'makefile',
  'license',
  '.env.example',
  '.gitignore',
]);

export const BLOCKED_BINARY_EXTENSIONS = new Set([
  '.exe', '.dll', '.so', '.dylib', '.bin', '.sh', '.bat', '.cmd',
  '.msi', '.dmg', '.app', '.wasm', '.class', '.jar', '.pyc', '.o',
  '.a', '.lib', '.elf', '.sys', '.drv', '.com', '.scr', '.ps1',
  '.vbs', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf',
  '.mp4', '.mp3', '.mov', '.avi', '.zip', '.tar', '.gz', '.7z', '.rar',
]);

const SKIP_DIRECTORY_SEGMENTS = [
  'node_modules/',
  '.git/',
  'dist/',
  'build/',
  '__pycache__/',
  '.venv/',
  '.next/',
  'coverage/',
  '.idea/',
  '.vscode/',
];

export interface UploadedRawFile {
  relativePath: string;
  buffer: Buffer;
  mimeType?: string;
}

export interface ValidatedProcessedFile {
  filePath: string;
  folderPath: string;
  fileName: string;
  extension: string;
  language: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  content: string;
  analysis: FileAnalysisSummary;
}

export interface UploadIngestionResult {
  repoName: string;
  uploadType: 'ZIP' | 'MULTI_FILE' | 'FOLDER';
  totalEntries: number;
  analyzedFilesCount: number;
  skippedCount: number;
  skippedReasons: string[];
  totalFolders: number;
  totalSizeBytes: number;
  totalAstNodes: number;
  averageQualityScore: number;
  primaryLanguage: string;
  files: ValidatedProcessedFile[];
}

/**
 * Normalizes and validates any relative file path against traversal (Zip Slip),
 * null bytes, Windows drive prefixes, or leading slashes.
 */
export function sanitizeRepoPath(rawPath: string): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null;
  if (rawPath.includes('\0')) return null;
  if (/^[a-zA-Z]:[\\/]/.test(rawPath)) return null;

  const forward = rawPath.replace(/\\/g, '/').trim();
  if (!forward || forward.startsWith('/')) return null;

  const normalized = path.posix.normalize(forward).replace(/^\.\//, '');
  if (
    !normalized ||
    normalized === '.' ||
    normalized === '..' ||
    normalized.startsWith('../') ||
    normalized.includes('/../') ||
    normalized.startsWith('/')
  ) {
    return null;
  }

  return normalized;
}

export function isBinaryOrExecutableBuffer(buf: Buffer): boolean {
  if (buf.length === 0) return false;
  // Windows PE ("MZ"), ELF ("\x7fELF"), Mach-O ("CAFEBABE"/"CFFAEDFE")
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return true;
  if (
    buf.length >= 4 &&
    buf[0] === 0x7f &&
    buf[1] === 0x45 &&
    buf[2] === 0x4c &&
    buf[3] === 0x46
  ) {
    return true;
  }
  if (
    buf.length >= 4 &&
    ((buf[0] === 0xca && buf[1] === 0xfe && buf[2] === 0xba && buf[3] === 0xbe) ||
      (buf[0] === 0xcf && buf[1] === 0xfa && buf[2] === 0xed && buf[3] === 0xfe))
  ) {
    return true;
  }

  // Null-byte check in first 4 KB
  const sampleLen = Math.min(buf.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

export function isAllowedDeveloperFile(filePath: string): { allowed: boolean; reason?: string } {
  const baseName = path.posix.basename(filePath).toLowerCase();
  const ext = path.posix.extname(filePath).toLowerCase();

  if (BLOCKED_BINARY_EXTENSIONS.has(ext)) {
    return { allowed: false, reason: `Blocked executable/binary extension (${ext}): ${filePath}` };
  }
  if (ALLOWED_EXACT_FILENAMES.has(baseName)) {
    return { allowed: true };
  }
  if (ext && ALLOWED_DEV_EXTENSIONS.has(ext)) {
    return { allowed: true };
  }
  return { allowed: false, reason: `Unsupported file extension (${ext || 'none'}): ${filePath}` };
}

function resolveUniqueFilePath(requestedPath: string, usedPaths: Set<string>): string {
  if (!usedPaths.has(requestedPath)) {
    usedPaths.add(requestedPath);
    return requestedPath;
  }
  const dir = path.posix.dirname(requestedPath);
  const ext = path.posix.extname(requestedPath);
  const stem = path.posix.basename(requestedPath, ext);
  let counter = 2;
  while (counter < 1000) {
    const candidateName = `${stem}-${counter}${ext}`;
    const candidate = dir === '.' ? candidateName : `${dir}/${candidateName}`;
    if (!usedPaths.has(candidate)) {
      usedPaths.add(candidate);
      return candidate;
    }
    counter += 1;
  }
  throw new Error(`Too many duplicate file paths for ${requestedPath}`);
}

function summarizeLanguages(files: ValidatedProcessedFile[]): string {
  const counts = new Map<string, number>();
  for (const f of files) {
    counts.set(f.language, (counts.get(f.language) || 0) + 1);
  }
  let primary = 'TypeScript';
  let best = -1;
  for (const [lang, count] of counts.entries()) {
    if (lang !== 'JSON' && lang !== 'Plaintext' && lang !== 'Markdown' && count > best) {
      primary = lang;
      best = count;
    }
  }
  if (best === -1 && files[0]) {
    primary = files[0].language;
  }
  return primary;
}

function countUniqueFolders(files: ValidatedProcessedFile[]): number {
  const folders = new Set<string>();
  for (const f of files) {
    if (!f.folderPath) continue;
    const parts = f.folderPath.split('/').filter(Boolean);
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      folders.add(acc);
    }
  }
  return folders.size;
}

export async function ingestZipBuffer(params: {
  buffer: Buffer;
  archiveName: string;
  customRepoName?: string;
}): Promise<UploadIngestionResult> {
  const { buffer, archiveName, customRepoName } = params;
  if (buffer.length === 0) {
    throw new Error('Uploaded ZIP archive is empty.');
  }
  if (buffer.length > UPLOAD_LIMITS.MAX_TOTAL_BYTES) {
    throw new Error('ZIP archive exceeds 25 MB maximum upload limit.');
  }

  let zip: AdmZip;
  try {
    zip = new AdmZip(buffer);
  } catch {
    throw new Error('Invalid or corrupted ZIP archive.');
  }

  const entries = zip.getEntries();
  if (entries.length > UPLOAD_LIMITS.MAX_ZIP_ENTRIES) {
    throw new Error(`Archive contains too many entries (${entries.length} > ${UPLOAD_LIMITS.MAX_ZIP_ENTRIES}).`);
  }

  let totalUncompressed = 0;
  let skippedCount = 0;
  const skippedReasons: string[] = [];
  const usedPaths = new Set<string>();
  const processed: ValidatedProcessedFile[] = [];

  for (const entry of entries) {
    if (entry.isDirectory) continue;

    // Strict Zip-Slip validation BEFORE inspecting content
    const safePath = sanitizeRepoPath(entry.entryName);
    if (!safePath) {
      throw new Error(`Unsafe archive entry path rejected (Zip-Slip protection): ${entry.entryName}`);
    }

    if (SKIP_DIRECTORY_SEGMENTS.some((seg) => safePath.startsWith(seg) || safePath.includes(`/${seg}`))) {
      skippedCount += 1;
      continue;
    }

    const compressedSize = Math.max(1, entry.header.compressedSize || 1);
    const declaredSize = Math.max(0, entry.header.size || 0);
    if (declaredSize > UPLOAD_LIMITS.MAX_FILE_BYTES) {
      skippedCount += 1;
      skippedReasons.push(`File exceeds 2 MB limit: ${safePath}`);
      continue;
    }

    if (declaredSize / compressedSize > UPLOAD_LIMITS.MAX_COMPRESSION_RATIO && declaredSize > 1024 * 1024) {
      throw new Error(`Suspicious compression ratio detected in archive entry (zip bomb protection): ${safePath}`);
    }

    const typeCheck = isAllowedDeveloperFile(safePath);
    if (!typeCheck.allowed) {
      skippedCount += 1;
      if (skippedReasons.length < 15 && typeCheck.reason) skippedReasons.push(typeCheck.reason);
      continue;
    }

    const data = entry.getData();
    if (data.length > UPLOAD_LIMITS.MAX_FILE_BYTES) {
      skippedCount += 1;
      skippedReasons.push(`Extracted file exceeds 2 MB limit: ${safePath}`);
      continue;
    }

    if (isBinaryOrExecutableBuffer(data)) {
      skippedCount += 1;
      skippedReasons.push(`Binary or executable signature blocked: ${safePath}`);
      continue;
    }

    totalUncompressed += data.length;
    if (totalUncompressed > UPLOAD_LIMITS.MAX_TOTAL_BYTES) {
      throw new Error('Extracted repository exceeds 25 MB total uncompressed size cap.');
    }

    if (processed.length >= UPLOAD_LIMITS.MAX_FILES) {
      skippedCount += 1;
      continue;
    }

    const finalPath = resolveUniqueFilePath(safePath, usedPaths);
    const content = data.toString('utf8');
    const analysis = await analyzeFileSource(content, finalPath);
    const folderPath = path.posix.dirname(finalPath) === '.' ? '' : path.posix.dirname(finalPath);
    const fileName = path.posix.basename(finalPath);
    const extension = path.posix.extname(finalPath).toLowerCase();

    processed.push({
      filePath: finalPath,
      folderPath,
      fileName,
      extension,
      language: analysis.language,
      mimeType: 'text/plain; charset=utf-8',
      sizeBytes: data.length,
      checksumSha256: crypto.createHash('sha256').update(data).digest('hex'),
      content,
      analysis,
    });
  }

  if (processed.length === 0) {
    throw new Error('No supported source code or configuration files found inside this ZIP archive.');
  }

  const baseName =
    (customRepoName || '').trim() ||
    archiveName.replace(/\.zip$/i, '').trim() ||
    'uploaded-archive';

  const totalAstNodes = processed.reduce((acc, f) => acc + f.analysis.astNodesCount, 0);
  const avgScore = Number(
    (
      processed.reduce((acc, f) => acc + f.analysis.maintainabilityIndex, 0) /
      Math.max(1, processed.length)
    ).toFixed(1)
  );

  return {
    repoName: baseName,
    uploadType: 'ZIP',
    totalEntries: entries.length,
    analyzedFilesCount: processed.length,
    skippedCount,
    skippedReasons,
    totalFolders: countUniqueFolders(processed),
    totalSizeBytes: totalUncompressed,
    totalAstNodes,
    averageQualityScore: avgScore,
    primaryLanguage: summarizeLanguages(processed),
    files: processed,
  };
}

export async function ingestRawFiles(params: {
  files: UploadedRawFile[];
  repoName: string;
  uploadType: 'MULTI_FILE' | 'FOLDER';
}): Promise<UploadIngestionResult> {
  const { files, repoName, uploadType } = params;
  if (!files || files.length === 0) {
    throw new Error('Select at least one source file to upload.');
  }
  if (files.length > UPLOAD_LIMITS.MAX_FILES) {
    throw new Error(`Upload exceeds maximum ${UPLOAD_LIMITS.MAX_FILES} files per repository.`);
  }

  let totalBytes = 0;
  let skippedCount = 0;
  const skippedReasons: string[] = [];
  const usedPaths = new Set<string>();
  const processed: ValidatedProcessedFile[] = [];

  for (const item of files) {
    const safePath = sanitizeRepoPath(item.relativePath);
    if (!safePath) {
      throw new Error(`Unsafe file path rejected (path traversal protection): ${item.relativePath}`);
    }

    if (SKIP_DIRECTORY_SEGMENTS.some((seg) => safePath.startsWith(seg) || safePath.includes(`/${seg}`))) {
      skippedCount += 1;
      continue;
    }

    if (item.buffer.length > UPLOAD_LIMITS.MAX_FILE_BYTES) {
      skippedCount += 1;
      skippedReasons.push(`File exceeds 2 MB limit: ${safePath}`);
      continue;
    }

    const typeCheck = isAllowedDeveloperFile(safePath);
    if (!typeCheck.allowed) {
      skippedCount += 1;
      if (skippedReasons.length < 15 && typeCheck.reason) skippedReasons.push(typeCheck.reason);
      continue;
    }

    if (isBinaryOrExecutableBuffer(item.buffer)) {
      skippedCount += 1;
      skippedReasons.push(`Binary or executable signature blocked: ${safePath}`);
      continue;
    }

    totalBytes += item.buffer.length;
    if (totalBytes > UPLOAD_LIMITS.MAX_TOTAL_BYTES) {
      throw new Error('Total upload size exceeds 25 MB repository limit.');
    }

    const finalPath = resolveUniqueFilePath(safePath, usedPaths);
    const content = item.buffer.toString('utf8');
    const analysis = await analyzeFileSource(content, finalPath);
    const folderPath = path.posix.dirname(finalPath) === '.' ? '' : path.posix.dirname(finalPath);
    const fileName = path.posix.basename(finalPath);
    const extension = path.posix.extname(finalPath).toLowerCase();

    processed.push({
      filePath: finalPath,
      folderPath,
      fileName,
      extension,
      language: analysis.language,
      mimeType: item.mimeType || 'text/plain; charset=utf-8',
      sizeBytes: item.buffer.length,
      checksumSha256: crypto.createHash('sha256').update(item.buffer).digest('hex'),
      content,
      analysis,
    });
  }

  if (processed.length === 0) {
    throw new Error(
      skippedReasons[0] || 'No valid developer source or configuration files were included in your upload.'
    );
  }

  const totalAstNodes = processed.reduce((acc, f) => acc + f.analysis.astNodesCount, 0);
  const avgScore = Number(
    (
      processed.reduce((acc, f) => acc + f.analysis.maintainabilityIndex, 0) /
      Math.max(1, processed.length)
    ).toFixed(1)
  );

  return {
    repoName: repoName.trim() || 'uploaded-workspace',
    uploadType,
    totalEntries: files.length,
    analyzedFilesCount: processed.length,
    skippedCount,
    skippedReasons,
    totalFolders: countUniqueFolders(processed),
    totalSizeBytes: totalBytes,
    totalAstNodes,
    averageQualityScore: avgScore,
    primaryLanguage: summarizeLanguages(processed),
    files: processed,
  };
}
