import fs from 'fs';
import path from 'path';
import type { UploadSourceType } from '@prisma/client';
import { getPrisma, withRlsTransaction } from './prisma.js';
import { isDatabaseConfigured } from '../config/database.js';
import {
  computeLangBadge,
  ensureUserOrganizationAndActivation,
  persistRepositoryWithFiles,
} from './workspaceService.js';
import { resolveServerAssignedRole } from './authorizationService.js';
import { analyzeFileSource } from '../analyzers/metricsCalculator.js';

interface LegacyStoreShape {
  users?: Array<{
    id: string;
    name: string;
    email: string;
    role?: string;
    emailVerified?: boolean;
    organization?: string;
    plan?: string;
    stackTags?: string[];
  }>;
  repos?: Array<{
    id: string;
    ownerId: string;
    name: string;
    description?: string;
    language?: string;
    sourceType?: string;
    files?: Array<{
      path: string;
      language?: string;
      content: string;
    }>;
  }>;
  notifications?: Array<{
    ownerId: string;
    title: string;
    detail: string;
    category?: string;
    read?: boolean;
    route?: string;
  }>;
}

const LEGACY_STORE_PATH = path.resolve(process.cwd(), '.codepilot-data', 'store.json');

/**
 * Non-destructively imports any legacy local store.json repositories & user metadata
 * into Neon PostgreSQL + Object Storage the first time Neon connects.
 */
export async function migrateLegacyJsonStoreToNeon(): Promise<{
  migratedUsers: number;
  migratedRepos: number;
}> {
  if (!isDatabaseConfigured() || !fs.existsSync(LEGACY_STORE_PATH)) {
    return { migratedUsers: 0, migratedRepos: 0 };
  }

  let parsed: LegacyStoreShape;
  try {
    parsed = JSON.parse(await fs.promises.readFile(LEGACY_STORE_PATH, 'utf8')) as LegacyStoreShape;
  } catch {
    return { migratedUsers: 0, migratedRepos: 0 };
  }

  const prisma = getPrisma();
  const userIdMap = new Map<string, { id: string; orgId: string; name: string; role: 'PLATFORM_ADMIN' | 'DEVELOPER' }>();
  let migratedUsers = 0;
  let migratedRepos = 0;

  for (const legacyUser of parsed.users || []) {
    const email = (legacyUser.email || '').trim().toLowerCase();
    if (!email) continue;
    const verified = legacyUser.emailVerified !== false;
    const assignedRole = resolveServerAssignedRole(email, verified, 'DEVELOPER');

    const dbUser = await prisma.user.upsert({
      where: { email },
      update: {},
      create: {
        name: legacyUser.name || 'Developer',
        email,
        emailVerified: verified,
        role: assignedRole,
        engineeringTitle: legacyUser.role || 'Software Engineer',
        plan: legacyUser.plan || 'Pro',
        stackTags: Array.isArray(legacyUser.stackTags)
          ? legacyUser.stackTags
          : ['TypeScript', 'Python'],
        accountStatus: verified ? 'ACTIVE' : 'PENDING_VERIFICATION',
      },
    });
    const org = await ensureUserOrganizationAndActivation(dbUser.id, legacyUser.organization);
    if (org) {
      userIdMap.set(legacyUser.id, {
        id: dbUser.id,
        orgId: org.id,
        name: dbUser.name,
        role: assignedRole === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'DEVELOPER',
      });
      migratedUsers += 1;
    }
  }

  for (const legacyRepo of parsed.repos || []) {
    // Skip any legacy GitHub-imported metadata references; preserve local/zip/sample code
    if (legacyRepo.sourceType === 'github') continue;
    const mappedOwner = userIdMap.get(legacyRepo.ownerId);
    if (!mappedOwner) continue;

    const existing = await withRlsTransaction(
      { userId: mappedOwner.id, role: mappedOwner.role, organizationId: mappedOwner.orgId },
      (tx) =>
        tx.repository.findFirst({
          where: { ownerId: mappedOwner.id, name: legacyRepo.name },
        })
    );
    if (existing) continue;

    const rawFiles = legacyRepo.files || [];
    if (rawFiles.length === 0) continue;

    const analyzedFiles = [];
    let totalBytes = 0;
    for (const f of rawFiles) {
      const content = typeof f.content === 'string' ? f.content : '';
      const analysis = await analyzeFileSource(content, f.path);
      const bytes = Buffer.byteLength(content, 'utf8');
      totalBytes += bytes;
      analyzedFiles.push({
        filePath: f.path,
        folderPath: path.posix.dirname(f.path) === '.' ? '' : path.posix.dirname(f.path),
        fileName: path.posix.basename(f.path),
        extension: path.posix.extname(f.path).toLowerCase(),
        language: analysis.language,
        mimeType: 'text/plain; charset=utf-8',
        sizeBytes: bytes,
        checksumSha256: '',
        content,
        analysis,
      });
    }

    const uploadType: UploadSourceType =
      legacyRepo.sourceType === 'zip' ? 'ZIP' : 'SAMPLE';

    await persistRepositoryWithFiles({
      ownerId: mappedOwner.id,
      actorName: mappedOwner.name,
      role: mappedOwner.role,
      organizationId: mappedOwner.orgId,
      repoName: legacyRepo.name,
      description: legacyRepo.description || `Migrated workspace repository (${computeLangBadge(legacyRepo.language || 'TypeScript')}).`,
      uploadType,
      primaryLanguage: legacyRepo.language || analyzedFiles[0]?.language || 'TypeScript',
      totalFolders: 1,
      totalSizeBytes: totalBytes,
      triggerLabel: 'Legacy Store Migration',
      files: analyzedFiles,
    });
    migratedRepos += 1;
  }

  return { migratedUsers, migratedRepos };
}
