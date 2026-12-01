import AdmZip from 'adm-zip';
import path from 'path';
import { analyzeFileSource, type FileAnalysisSummary } from './metricsCalculator.js';

export interface ZipInspectResult {
  archiveName: string;
  totalEntries: number;
  analyzedFilesCount: number;
  skippedCount: number;
  totalAstNodes: number;
  averageQualityScore: number;
  primaryLanguage: string;
  files: {
    path: string;
    language: string;
    sizeBytes: number;
    content: string;
    analysis: FileAnalysisSummary;
  }[];
}

const ALLOWED_EXT = new Set([
  '.ts', '.tsx', '.mts', '.cts',
  '.js', '.jsx', '.mjs', '.cjs',
  '.py', '.java', '.c', '.h',
  '.cpp', '.cc', '.cxx', '.hpp', '.hh',
  '.go', '.rs', '.php',
  '.html', '.htm', '.css', '.scss', '.less',
  '.sql', '.json', '.yml', '.yaml', '.md', '.mdx',
]);

const SKIP_SEGMENTS = ['node_modules/', '.git/', 'dist/', 'build/', '__pycache__/', '.venv/'];
const MAX_FILES = 150;
const MAX_FILE_BYTES = 512 * 1024; // 512 KB per source file
const MAX_TOTAL_UNCOMPRESSED = 15 * 1024 * 1024; // 15 MB

function isSafeRelativeZipPath(entryName: string): string | null {
  if (!entryName || entryName.includes('\0')) return null;
  const normalized = path.posix.normalize(entryName.replace(/\\/g, '/'));
  if (normalized.startsWith('/') || normalized.startsWith('..') || normalized.includes('/../')) {
    return null;
  }
  return normalized.replace(/^\.\//, '');
}

export async function inspectZipArchive(
  buffer: Buffer,
  archiveName: string
): Promise<ZipInspectResult> {
  const zip = new AdmZip(buffer);
  const entries = zip.getEntries();

  let totalUncompressed = 0;
  let skippedCount = 0;
  const analyzedFiles: ZipInspectResult['files'] = [];
  const langCounts = new Map<string, number>();

  for (const entry of entries) {
    if (entry.isDirectory) continue;
    const safePath = isSafeRelativeZipPath(entry.entryName);
    if (!safePath) {
      throw new Error(`Unsafe archive entry path rejected (Zip-Slip protection): ${entry.entryName}`);
    }

    if (SKIP_SEGMENTS.some((seg) => safePath.includes(seg))) {
      skippedCount += 1;
      continue;
    }

    const ext = path.posix.extname(safePath).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
      skippedCount += 1;
      continue;
    }

    if (entry.header.size > MAX_FILE_BYTES) {
      skippedCount += 1;
      continue;
    }

    totalUncompressed += entry.header.size;
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED) {
      throw new Error('Archive exceeds 15 MB uncompressed source inspection limit.');
    }

    if (analyzedFiles.length >= MAX_FILES) {
      skippedCount += 1;
      continue;
    }

    const content = entry.getData().toString('utf8');
    const analysis = await analyzeFileSource(content, safePath);
    langCounts.set(analysis.language, (langCounts.get(analysis.language) || 0) + 1);

    analyzedFiles.push({
      path: safePath,
      language: analysis.language,
      sizeBytes: entry.header.size,
      content,
      analysis,
    });
  }

  let primaryLanguage = 'TypeScript';
  let maxCount = -1;
  for (const [lang, count] of langCounts.entries()) {
    if (lang !== 'JSON' && lang !== 'Plaintext' && count > maxCount) {
      primaryLanguage = lang;
      maxCount = count;
    }
  }

  const totalAstNodes = analyzedFiles.reduce((acc, f) => acc + f.analysis.astNodesCount, 0);
  const averageQualityScore =
    analyzedFiles.length > 0
      ? Number(
          (
            analyzedFiles.reduce((acc, f) => acc + f.analysis.maintainabilityIndex, 0) /
            analyzedFiles.length
          ).toFixed(1)
        )
      : 0;

  return {
    archiveName,
    totalEntries: entries.length,
    analyzedFilesCount: analyzedFiles.length,
    skippedCount,
    totalAstNodes,
    averageQualityScore,
    primaryLanguage,
    files: analyzedFiles,
  };
}
