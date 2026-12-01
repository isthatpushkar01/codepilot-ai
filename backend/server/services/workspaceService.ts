import crypto from 'crypto';
import type { Prisma, SystemRole, UploadSourceType } from '@prisma/client';
import { analyzeFileSource, type FileAnalysisSummary } from '../analyzers/metricsCalculator.js';
import { getPrisma, withRlsTransaction } from './prisma.js';
import { getObjectStorageStatus, getObjectText, putObject } from '../storage/objectStorage.js';
import type { ValidatedProcessedFile } from '../upload/uploadManager.js';

const SAMPLE_TS_AUTH = `import crypto from 'crypto';

export interface SessionToken {
  userId: string;
  issuedAt: number;
  signature: string;
}

export class AuthOrchestrator {
  private readonly cache = new Map<string, SessionToken>();

  public async authenticateSession(tokenId: string, secret: string): Promise<SessionToken> {
    if (!tokenId || tokenId.length < 8) {
      throw new Error('Invalid token identifier');
    }
    const existing = this.cache.get(tokenId);
    if (existing) {
      return existing;
    }

    const digest = crypto
      .createHmac('sha256', secret)
      .update(tokenId)
      .digest('hex');

    const record: SessionToken = {
      userId: tokenId.slice(0, 12),
      issuedAt: Date.now(),
      signature: digest,
    };

    this.cache.set(tokenId, record);
    return record;
  }

  public revokeSession(tokenId: string): boolean {
    return this.cache.delete(tokenId);
  }
}
`;

const SAMPLE_PY_VALIDATOR = `import hashlib
import json

def compute_payload_digest(payload: dict) -> str:
    serialized = json.dumps(payload, sort_keys=True)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()

def normalize_scores(values, bucket=[]):
    total = 0
    for item in values:
        if item > 0:
            if item < 100:
                bucket.append(item)
                total += item
            else:
                bucket.append(100)
                total += 100
        elif item == 0:
            bucket.append(0)
    return total, bucket

def unsafe_eval_example(expr: str):
    return eval(expr)
`;

const SAMPLE_PY_TEST = `import unittest
from target_module import compute_payload_digest, normalize_scores

class TestValidator(unittest.TestCase):
    def test_digest_deterministic(self):
        d1 = compute_payload_digest({"b": 2, "a": 1})
        d2 = compute_payload_digest({"a": 1, "b": 2})
        self.assertEqual(d1, d2)

    def test_normalize_scores(self):
        total, items = normalize_scores([10, 20, 120], [])
        self.assertEqual(total, 130)
        self.assertEqual(items, [10, 20, 100])

if __name__ == "__main__":
    unittest.main()
`;

export function getSampleTestSuiteCode(): string {
  return SAMPLE_PY_TEST;
}

export function computeLangBadge(language: string): string {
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

export function slugify(input: string, fallback = 'workspace'): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export async function ensureUserOrganizationAndActivation(userId: string, preferredOrgName?: string) {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { organization: true },
  });
  if (!user) return null;

  let org = user.organization;
  if (!org) {
    const baseName = preferredOrgName?.trim() || `${user.name.split(' ')[0] || 'CodePilot'} Workspace`;
    const uniqueSuffix = crypto.randomBytes(2).toString('hex');
    const orgSlug = `${slugify(baseName, 'workspace')}-${uniqueSuffix}`;
    org = await prisma.organization.create({
      data: {
        name: baseName,
        slug: orgSlug,
        plan: user.plan || 'Pro',
      },
    });
    await prisma.user.update({
      where: { id: user.id },
      data: {
        organizationId: org.id,
        accountStatus: user.emailVerified ? 'ACTIVE' : user.accountStatus,
      },
    });
  } else if (user.emailVerified && user.accountStatus === 'PENDING_VERIFICATION') {
    await prisma.user.update({
      where: { id: user.id },
      data: { accountStatus: 'ACTIVE' },
    });
  }

  await withRlsTransaction(
    { userId: user.id, role: user.role, organizationId: org.id },
    async (tx) => {
      await tx.organizationMember.upsert({
        where: {
          organizationId_userId: { organizationId: org.id, userId: user.id },
        },
        update: {},
        create: {
          organizationId: org.id,
          userId: user.id,
          role: user.role,
        },
      });
      await tx.userPreference.upsert({
        where: { userId: user.id },
        update: {},
        create: { userId: user.id },
      });
    }
  );

  return org;
}

export async function persistRepositoryWithFiles(params: {
  ownerId: string;
  actorName: string;
  role: SystemRole;
  organizationId: string;
  repoName: string;
  description: string;
  uploadType: UploadSourceType;
  primaryLanguage: string;
  totalFolders: number;
  totalSizeBytes: number;
  triggerLabel: string;
  files: {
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
  }[];
}) {
  const repoId = `repo-${crypto.randomBytes(5).toString('hex')}`;
  const storageStatus = getObjectStorageStatus();
  const storagePrefix = `repos/${params.ownerId}/${repoId}`;
  const slug = slugify(params.repoName, repoId);

  const uploadedObjects: {
    filePath: string;
    folderPath: string;
    fileName: string;
    extension: string;
    language: string;
    mimeType: string;
    sizeBytes: number;
    checksumSha256: string;
    storageReference: string;
    storageProvider: string;
    versionStorageReference: string;
    analysis: FileAnalysisSummary;
  }[] = [];

  for (const file of params.files) {
    const objectMeta = await putObject(
      `${storagePrefix}/files/${file.filePath}`,
      file.content,
      file.mimeType
    );
    const verId = `ver-${crypto.randomBytes(5).toString('hex')}`;
    const verMeta = await putObject(
      `${storagePrefix}/versions/${verId}/${file.filePath}`,
      file.content,
      file.mimeType
    );
    uploadedObjects.push({
      ...file,
      storageReference: objectMeta.reference,
      storageProvider: objectMeta.provider,
      versionStorageReference: verMeta.reference,
    });
  }

  const totalAstNodes = uploadedObjects.reduce((a, f) => a + f.analysis.astNodesCount, 0);
  const issuesCount = uploadedObjects.reduce((a, f) => a + f.analysis.findings.length, 0);
  const qualityScore =
    uploadedObjects.length > 0
      ? Number(
          (
            uploadedObjects.reduce((a, f) => a + f.analysis.maintainabilityIndex, 0) /
            uploadedObjects.length
          ).toFixed(1)
        )
      : 85;

  const createdRepo = await withRlsTransaction(
    { userId: params.ownerId, role: params.role, organizationId: params.organizationId },
    async (tx) => {
      const repo = await tx.repository.create({
        data: {
          id: repoId,
          ownerId: params.ownerId,
          organizationId: params.organizationId,
          name: params.repoName,
          slug,
          description: params.description,
          uploadType: params.uploadType,
          primaryLanguage: params.primaryLanguage,
          langBadge: computeLangBadge(params.primaryLanguage),
          totalFiles: uploadedObjects.length,
          totalFolders: params.totalFolders,
          totalSizeBytes: params.totalSizeBytes,
          astNodesCount: totalAstNodes,
          issuesCount,
          qualityScore,
          qualityDelta: params.uploadType === 'SAMPLE' ? 'Baseline' : 'New Upload',
          status: issuesCount > 5 ? 'Attention' : 'Active',
          analysisStatus: 'completed',
          storageProvider: storageStatus.provider,
          storagePrefix,
        },
      });

      for (const f of uploadedObjects) {
        const createdFile = await tx.repositoryFile.create({
          data: {
            repositoryId: repo.id,
            filePath: f.filePath,
            folderPath: f.folderPath,
            fileName: f.fileName,
            extension: f.extension,
            language: f.language,
            mimeType: f.mimeType,
            sizeBytes: f.sizeBytes,
            checksumSha256: f.checksumSha256,
            storageReference: f.storageReference,
            storageProvider: f.storageProvider,
            loc: f.analysis.loc,
            astNodesCount: f.analysis.astNodesCount,
            avgComplexity: f.analysis.avgComplexity,
            maintainabilityIndex: f.analysis.maintainabilityIndex,
          },
        });

        await tx.repositoryAnalysis.create({
          data: {
            repositoryId: repo.id,
            fileId: createdFile.id,
            loc: f.analysis.loc,
            astNodesCount: f.analysis.astNodesCount,
            maxDepth: f.analysis.maxDepth,
            parseLatencyMs: f.analysis.parseLatencyMs,
            avgComplexity: f.analysis.avgComplexity,
            duplicationPct: f.analysis.duplicationPct,
            maintainabilityIndex: f.analysis.maintainabilityIndex,
            capabilityTier: f.analysis.capabilityTier,
            capabilityLabel: f.analysis.capabilityLabel,
            syntaxErrors: f.analysis.syntaxErrors as unknown as Prisma.InputJsonValue,
            diagnostics: f.analysis.diagnostics as unknown as Prisma.InputJsonValue,
            findings: f.analysis.findings as unknown as Prisma.InputJsonValue,
            nodes: f.analysis.nodes as unknown as Prisma.InputJsonValue,
          },
        });

        await tx.codeVersion.create({
          data: {
            ownerId: params.ownerId,
            organizationId: params.organizationId,
            repositoryId: repo.id,
            filePath: f.filePath,
            source: 'original',
            authorName: params.actorName,
            authorId: params.ownerId,
            summary: `Initial baseline snapshot (${params.triggerLabel}).`,
            storageReference: f.versionStorageReference,
            checksumSha256: f.checksumSha256,
            sizeBytes: f.sizeBytes,
          },
        });
      }

      await tx.analysisRun.create({
        data: {
          id: `RUN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          ownerId: params.ownerId,
          organizationId: params.organizationId,
          repositoryId: repo.id,
          repoName: repo.name,
          trigger: params.triggerLabel,
          status: issuesCount > 0 ? 'Issues Flagged' : 'Passed',
          qualityBefore: qualityScore,
          qualityAfter: qualityScore,
          issuesFound: issuesCount,
          astNodes: totalAstNodes,
          durationSec: 1.2,
          summary: `Indexed ${uploadedObjects.length} files (${totalAstNodes} AST nodes, ${issuesCount} findings).`,
        },
      });

      await tx.auditLog.create({
        data: {
          ownerId: params.ownerId,
          organizationId: params.organizationId,
          repositoryId: repo.id,
          action: 'repository_uploaded',
          actorId: params.ownerId,
          actorName: params.actorName,
          detail: `${params.triggerLabel}: indexed ${uploadedObjects.length} files (${totalAstNodes} AST nodes).`,
        },
      });

      return repo;
    }
  );

  return createdRepo;
}

export async function seedStarterWorkspaceIfEmpty(userId: string) {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { organization: true },
  });
  if (!user) return;
  const org = await ensureUserOrganizationAndActivation(user.id);
  if (!org) return;

  const existingCount = await withRlsTransaction(
    { userId: user.id, role: user.role, organizationId: org.id },
    (tx) => tx.repository.count({ where: { ownerId: user.id } })
  );
  if (existingCount > 0) return;

  const tsAnalysis = await analyzeFileSource(SAMPLE_TS_AUTH, 'src/core/auth_orchestrator.ts');
  const pyAnalysis = await analyzeFileSource(SAMPLE_PY_VALIDATOR, 'services/token_validator.py');

  const sampleFiles: ValidatedProcessedFile[] = [
    {
      filePath: 'src/core/auth_orchestrator.ts',
      folderPath: 'src/core',
      fileName: 'auth_orchestrator.ts',
      extension: '.ts',
      language: 'TypeScript',
      mimeType: 'text/plain; charset=utf-8',
      sizeBytes: Buffer.byteLength(SAMPLE_TS_AUTH, 'utf8'),
      checksumSha256: crypto.createHash('sha256').update(SAMPLE_TS_AUTH).digest('hex'),
      content: SAMPLE_TS_AUTH,
      analysis: tsAnalysis,
    },
    {
      filePath: 'services/token_validator.py',
      folderPath: 'services',
      fileName: 'token_validator.py',
      extension: '.py',
      language: 'Python',
      mimeType: 'text/plain; charset=utf-8',
      sizeBytes: Buffer.byteLength(SAMPLE_PY_VALIDATOR, 'utf8'),
      checksumSha256: crypto.createHash('sha256').update(SAMPLE_PY_VALIDATOR).digest('hex'),
      content: SAMPLE_PY_VALIDATOR,
      analysis: pyAnalysis,
    },
  ];

  const repo = await persistRepositoryWithFiles({
    ownerId: user.id,
    actorName: user.name,
    role: user.role,
    organizationId: org.id,
    repoName: 'codepilot-sample-workspace',
    description: 'Starter TypeScript & Python workspace indexed with real AST & security rules.',
    uploadType: 'SAMPLE',
    primaryLanguage: 'TypeScript',
    totalFolders: 2,
    totalSizeBytes: sampleFiles.reduce((a, f) => a + f.sizeBytes, 0),
    triggerLabel: 'Starter Workspace Seed',
    files: sampleFiles,
  });

  await withRlsTransaction(
    { userId: user.id, role: user.role, organizationId: org.id },
    async (tx) => {
      await tx.notification.createMany({
        data: [
          {
            ownerId: user.id,
            title: 'Static AST Scan Completed',
            detail: `${repo.name} indexed (${repo.astNodesCount} AST nodes, ${repo.issuesCount} findings).`,
            category: 'security',
            route: '/security-analysis',
          },
          {
            ownerId: user.id,
            title: 'Upload Your Own Project',
            detail: 'Upload a ZIP archive, multi-file bundle, or entire project folder in Repository Upload Studio.',
            category: 'system',
            route: '/repositories/upload',
          },
        ],
      });

      const reportId = `REP-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      await tx.report.create({
        data: {
          id: reportId,
          ownerId: user.id,
          organizationId: org.id,
          repositoryId: repo.id,
          title: `${repo.name} Initial Codebase Audit`,
          repoName: repo.name,
          scope: `${repo.totalFiles} source files analyzed`,
          format: 'JSON + SARIF',
          score: `${repo.qualityScore} / 100`,
          merkleHash: `0x${crypto.createHash('sha256').update(repo.id).digest('hex').slice(0, 12)}`,
          status: 'Certified',
          summary: `Automated AST quality and security baseline for ${repo.name}.`,
          findingsCount: repo.issuesCount,
          metrics: {
            maintainability: repo.qualityScore,
            avgComplexity: Number(
              ((tsAnalysis.avgComplexity + pyAnalysis.avgComplexity) / 2).toFixed(1)
            ),
            duplicationPct: Number(
              ((tsAnalysis.duplicationPct + pyAnalysis.duplicationPct) / 2).toFixed(1)
            ),
            securityCritical:
              tsAnalysis.findings.filter((f) => f.severity === 'Critical').length +
              pyAnalysis.findings.filter((f) => f.severity === 'Critical').length,
          },
        },
      });
    }
  );
}

export async function recomputeRepositoryMetricsInTx(
  tx: Prisma.TransactionClient,
  repositoryId: string
) {
  const repo = await tx.repository.findUnique({ where: { id: repositoryId } });
  if (!repo) return null;

  const files = await tx.repositoryFile.findMany({
    where: { repositoryId },
    include: { analyses: true },
  });

  const folders = new Set<string>();
  for (const f of files) {
    if (!f.folderPath) continue;
    const parts = f.folderPath.split('/').filter(Boolean);
    let acc = '';
    for (const p of parts) {
      acc = acc ? `${acc}/${p}` : p;
      folders.add(acc);
    }
  }

  const totalAst = files.reduce((a, f) => a + f.astNodesCount, 0);
  const totalBytes = files.reduce((a, f) => a + f.sizeBytes, 0);
  const totalIssues = files.reduce((a, f) => {
    const arr = f.analyses[0]?.findings;
    return a + (Array.isArray(arr) ? arr.length : 0);
  }, 0);

  const avgQuality =
    files.length > 0
      ? Number(
          (files.reduce((a, f) => a + f.maintainabilityIndex, 0) / files.length).toFixed(1)
        )
      : 85;
  const diff = Number((avgQuality - repo.qualityScore).toFixed(1));
  const delta = diff >= 0 ? `+${diff}` : `${diff}`;

  return tx.repository.update({
    where: { id: repositoryId },
    data: {
      totalFiles: files.length,
      totalFolders: folders.size,
      totalSizeBytes: totalBytes,
      astNodesCount: totalAst,
      issuesCount: totalIssues,
      qualityScore: avgQuality,
      qualityDelta: delta,
      status: totalIssues > 5 ? 'Attention' : 'Active',
      lastAnalyzedAt: new Date(),
    },
  });
}

export function formatRepositorySummaryForClient(repo: {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string;
  uploadType: UploadSourceType;
  primaryLanguage: string;
  langBadge: string;
  totalFiles: number;
  totalFolders: number;
  totalSizeBytes: number;
  astNodesCount: number;
  issuesCount: number;
  qualityScore: number;
  qualityDelta: string;
  status: string;
  storageProvider: string;
  lastAnalyzedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: repo.id,
    ownerId: repo.ownerId,
    name: repo.name,
    owner: repo.uploadType.toLowerCase(),
    fullName: repo.name,
    language: repo.primaryLanguage,
    langBadge: repo.langBadge,
    branch: repo.uploadType,
    commitSha: repo.id.slice(-7),
    filesCount: repo.totalFiles,
    totalFolders: repo.totalFolders,
    totalSizeBytes: repo.totalSizeBytes,
    astNodes: repo.astNodesCount,
    qualityScore: repo.qualityScore,
    qualityDelta: repo.qualityDelta,
    issuesCount: repo.issuesCount,
    status: repo.status,
    storageProvider: repo.storageProvider,
    lastAnalyzed: repo.lastAnalyzedAt.toLocaleDateString(),
    lastAnalyzedAt: repo.lastAnalyzedAt.toISOString(),
    createdAt: repo.createdAt.toISOString(),
    updatedAt: repo.updatedAt.toISOString(),
    description: repo.description,
    sourceType: repo.uploadType.toLowerCase(),
  };
}

export async function hydrateRepositoryFileForClient(file: {
  id: string;
  filePath: string;
  folderPath: string;
  fileName: string;
  extension: string;
  language: string;
  sizeBytes: number;
  storageReference: string;
  storageProvider: string;
  analyses?: {
    loc: number;
    astNodesCount: number;
    maxDepth: number;
    parseLatencyMs: number;
    avgComplexity: number;
    duplicationPct: number;
    maintainabilityIndex: number;
    capabilityTier: string;
    capabilityLabel: string;
    syntaxErrors: unknown;
    diagnostics: unknown;
    findings: unknown;
    nodes: unknown;
  }[];
}) {
  let content = '';
  try {
    content = await getObjectText(file.storageReference);
  } catch {
    content = '// File content unavailable from object storage.';
  }
  const analysisRow = file.analyses?.[0];
  return {
    id: file.id,
    path: file.filePath,
    folderPath: file.folderPath,
    fileName: file.fileName,
    extension: file.extension,
    language: file.language,
    sizeBytes: file.sizeBytes,
    storageProvider: file.storageProvider,
    content,
    analysis: analysisRow
      ? {
          language: file.language,
          capabilityTier: analysisRow.capabilityTier,
          capabilityLabel: analysisRow.capabilityLabel,
          loc: analysisRow.loc,
          astNodesCount: analysisRow.astNodesCount,
          maxDepth: analysisRow.maxDepth,
          parseLatencyMs: analysisRow.parseLatencyMs,
          avgComplexity: analysisRow.avgComplexity,
          duplicationPct: analysisRow.duplicationPct,
          maintainabilityIndex: analysisRow.maintainabilityIndex,
          syntaxErrors: Array.isArray(analysisRow.syntaxErrors) ? analysisRow.syntaxErrors : [],
          diagnostics: Array.isArray(analysisRow.diagnostics) ? analysisRow.diagnostics : [],
          findings: Array.isArray(analysisRow.findings) ? analysisRow.findings : [],
          nodes: Array.isArray(analysisRow.nodes) ? analysisRow.nodes : [],
        }
      : undefined,
  };
}
