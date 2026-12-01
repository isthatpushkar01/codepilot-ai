import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import type { Prisma, SystemRole, UploadSourceType } from '@prisma/client';
import { analyzeFileSource } from '../analyzers/metricsCalculator.js';
import { authenticate, type AuthedRequest } from '../middleware/authenticate.js';
import { requireOrganization } from '../middleware/requireOrganization.js';
import { requireRepositoryAccess } from '../middleware/requireOwnership.js';
import { requirePermission } from '../middleware/requireRole.js';
import { isValidSystemRole } from '../services/authorizationService.js';
import { getPrisma, withRlsTransaction } from '../services/prisma.js';
import {
  formatRepositorySummaryForClient,
  hydrateRepositoryFileForClient,
  persistRepositoryWithFiles,
  recomputeRepositoryMetricsInTx,
  slugify,
} from '../services/workspaceService.js';
import {
  deleteObjectPrefix,
  getObjectBuffer,
  getObjectStorageStatus,
  getObjectText,
  putObject,
} from '../storage/objectStorage.js';
import {
  ALLOWED_DEV_EXTENSIONS,
  ALLOWED_EXACT_FILENAMES,
  ingestRawFiles,
  ingestZipBuffer,
  sanitizeRepoPath,
  UPLOAD_LIMITS,
} from '../upload/uploadManager.js';

export const repositoriesRouter = express.Router();

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: UPLOAD_LIMITS.MAX_TOTAL_BYTES,
    files: UPLOAD_LIMITS.MAX_FILES,
    fields: 40,
  },
});

function handleMulterUpload(req: Request, res: Response): Promise<void> {
  return new Promise((resolve, reject) => {
    uploadMiddleware.any()(req, res, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

repositoriesRouter.get(
  '/repos/upload-capabilities',
  authenticate,
  (_req: AuthedRequest, res: Response) => {
    res.json({
      limits: UPLOAD_LIMITS,
      allowedExtensions: Array.from(ALLOWED_DEV_EXTENSIONS),
      allowedExactFilenames: Array.from(ALLOWED_EXACT_FILENAMES),
      storage: getObjectStorageStatus(),
    });
  }
);

repositoriesRouter.get('/repos', authenticate, async (req: AuthedRequest, res: Response) => {
  const repos = await withRlsTransaction(req.auth!, (tx) =>
    tx.repository.findMany({
      include: {
        files: {
          select: { filePath: true },
          orderBy: { filePath: 'asc' },
        },
      },
      orderBy: { updatedAt: 'desc' },
    })
  );

  res.json({
    repos: repos.map((r) => ({
      ...formatRepositorySummaryForClient(r),
      filePaths: r.files.map((f) => f.filePath),
    })),
    storage: getObjectStorageStatus(),
  });
});

repositoriesRouter.post(
  '/repos/upload',
  authenticate,
  requirePermission('repo:create'),
  requireOrganization,
  async (req: AuthedRequest, res: Response) => {
    const contentType = req.headers['content-type'] || '';
    const uploadedFilesToDrop: Express.Multer.File[] = [];

    try {
      const orgId = req.auth!.organizationId!;

      if (contentType.includes('multipart/form-data')) {
        await handleMulterUpload(req, res);
        const files = (req.files as Express.Multer.File[]) || [];
        uploadedFilesToDrop.push(...files);

        if (files.length === 0) {
          res.status(400).json({ error: 'No files were attached to the upload request.' });
          return;
        }

        const requestedMode = String(req.body?.uploadType || '').toUpperCase();
        const customRepoName = String(req.body?.repoName || '').trim();
        const customDescription = String(req.body?.description || '').trim();

        let relativePaths: string[] = [];
        if (typeof req.body?.relativePaths === 'string' && req.body.relativePaths.trim()) {
          try {
            const parsed = JSON.parse(req.body.relativePaths);
            if (Array.isArray(parsed)) {
              relativePaths = parsed.map((p) => String(p));
            }
          } catch {
            // ignore malformed relativePaths JSON; fallback to originalname
          }
        }

        const isSingleZip =
          files.length === 1 &&
          (requestedMode === 'ZIP' || files[0].originalname.toLowerCase().endsWith('.zip'));

        const ingestion = isSingleZip
          ? await ingestZipBuffer({
              buffer: files[0].buffer,
              archiveName: files[0].originalname,
              customRepoName,
            })
          : await ingestRawFiles({
              repoName:
                customRepoName ||
                (relativePaths[0]?.includes('/')
                  ? relativePaths[0].split('/')[0]
                  : `project-${crypto.randomBytes(2).toString('hex')}`),
              uploadType: requestedMode === 'FOLDER' ? 'FOLDER' : 'MULTI_FILE',
              files: files.map((f, idx) => ({
                relativePath: relativePaths[idx] || f.originalname,
                buffer: f.buffer,
                mimeType: f.mimetype,
              })),
            });

        const description =
          customDescription ||
          `${ingestion.uploadType} upload: ${ingestion.analyzedFilesCount} source files across ${ingestion.totalFolders} folder(s), ${ingestion.totalAstNodes.toLocaleString()} AST nodes parsed.`;

        const created = await persistRepositoryWithFiles({
          ownerId: req.auth!.userId,
          actorName: req.auth!.name,
          role: req.auth!.role,
          organizationId: orgId,
          repoName: ingestion.repoName,
          description,
          uploadType: ingestion.uploadType,
          primaryLanguage: ingestion.primaryLanguage,
          totalFolders: ingestion.totalFolders,
          totalSizeBytes: ingestion.totalSizeBytes,
          triggerLabel: `${ingestion.uploadType} Upload (${ingestion.repoName})`,
          files: ingestion.files,
        });

        res.status(201).json({
          repo: formatRepositorySummaryForClient(created),
          inspectedSummary: {
            repoName: ingestion.repoName,
            uploadType: ingestion.uploadType,
            totalEntries: ingestion.totalEntries,
            analyzedFilesCount: ingestion.analyzedFilesCount,
            skippedCount: ingestion.skippedCount,
            skippedReasons: ingestion.skippedReasons,
            totalFolders: ingestion.totalFolders,
            totalSizeBytes: ingestion.totalSizeBytes,
            totalAstNodes: ingestion.totalAstNodes,
            averageQualityScore: ingestion.averageQualityScore,
            primaryLanguage: ingestion.primaryLanguage,
          },
          storage: getObjectStorageStatus(),
        });
        return;
      }

      // JSON base64 .zip fallback
      const { archiveName, base64Data, repoName, description } = req.body || {};
      if (!archiveName || !base64Data || typeof base64Data !== 'string') {
        res.status(400).json({ error: 'Multipart files or archiveName + base64Data are required.' });
        return;
      }
      const rawBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const buffer = Buffer.from(rawBase64, 'base64');

      const ingestion = await ingestZipBuffer({
        buffer,
        archiveName: String(archiveName),
        customRepoName: typeof repoName === 'string' ? repoName : undefined,
      });

      const created = await persistRepositoryWithFiles({
        ownerId: req.auth!.userId,
        actorName: req.auth!.name,
        role: req.auth!.role,
        organizationId: orgId,
        repoName: ingestion.repoName,
        description:
          (typeof description === 'string' && description.trim()) ||
          `ZIP upload: ${ingestion.analyzedFilesCount} source files extracted (${ingestion.skippedCount} skipped), ${ingestion.totalAstNodes} AST nodes parsed.`,
        uploadType: 'ZIP' as UploadSourceType,
        primaryLanguage: ingestion.primaryLanguage,
        totalFolders: ingestion.totalFolders,
        totalSizeBytes: ingestion.totalSizeBytes,
        triggerLabel: `ZIP Upload (${archiveName})`,
        files: ingestion.files,
      });

      res.status(201).json({
        repo: formatRepositorySummaryForClient(created),
        inspectedSummary: {
          repoName: ingestion.repoName,
          uploadType: ingestion.uploadType,
          totalEntries: ingestion.totalEntries,
          analyzedFilesCount: ingestion.analyzedFilesCount,
          skippedCount: ingestion.skippedCount,
          skippedReasons: ingestion.skippedReasons,
          totalFolders: ingestion.totalFolders,
          totalSizeBytes: ingestion.totalSizeBytes,
          totalAstNodes: ingestion.totalAstNodes,
          averageQualityScore: ingestion.averageQualityScore,
          primaryLanguage: ingestion.primaryLanguage,
        },
        storage: getObjectStorageStatus(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Repository upload failed.';
      const status = msg.includes('File too large') || msg.includes('25 MB') ? 413 : 400;
      res.status(status).json({ error: msg });
    } finally {
      // Clear temporary memory buffers after extraction
      for (const f of uploadedFilesToDrop) {
        if (f.buffer) {
          f.buffer.fill(0);
        }
      }
    }
  }
);

repositoriesRouter.get(
  '/repos/:repoId',
  authenticate,
  requireRepositoryAccess('read'),
  async (req: AuthedRequest, res: Response) => {
    const repoId = String(req.params.repoId);
    const repo = await withRlsTransaction(req.auth!, (tx) =>
      tx.repository.findUnique({
        where: { id: repoId },
        include: {
          files: {
            include: { analyses: true },
            orderBy: { filePath: 'asc' },
          },
          shares: {
            include: {
              sharedWith: { select: { id: true, name: true, email: true } },
            },
          },
        },
      })
    );

    if (!repo) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    const hydratedFiles = await Promise.all(
      repo.files.map((file) => hydrateRepositoryFileForClient(file))
    );

    res.json({
      repo: {
        ...formatRepositorySummaryForClient(repo),
        files: hydratedFiles,
        shares: repo.shares.map((s) => ({
          id: s.id,
          role: s.role,
          userId: s.sharedWith.id,
          name: s.sharedWith.name,
          email: s.sharedWith.email,
        })),
      },
      storage: getObjectStorageStatus(),
    });
  }
);

repositoriesRouter.patch(
  '/repos/:repoId',
  authenticate,
  requireRepositoryAccess('manage'),
  async (req: AuthedRequest, res: Response) => {
    const repoId = String(req.params.repoId);
    const { name, description } = req.body || {};

    const nextName = typeof name === 'string' && name.trim().length >= 2 ? name.trim().slice(0, 120) : undefined;
    const nextDesc = typeof description === 'string' ? description.trim().slice(0, 500) : undefined;

    if (!nextName && nextDesc === undefined) {
      res.status(400).json({ error: 'Provide a new repository name or description.' });
      return;
    }

    const updated = await withRlsTransaction(req.auth!, async (tx) => {
      const repo = await tx.repository.update({
        where: { id: repoId },
        data: {
          ...(nextName ? { name: nextName, slug: slugify(nextName, repoId) } : {}),
          ...(nextDesc !== undefined ? { description: nextDesc } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          ownerId: repo.ownerId,
          organizationId: repo.organizationId,
          repositoryId: repo.id,
          action: 'repository_updated',
          actorId: req.auth!.userId,
          actorName: req.auth!.name,
          detail: `Updated metadata for repository "${repo.name}".`,
        },
      });
      return repo;
    });

    res.json({ repo: formatRepositorySummaryForClient(updated) });
  }
);

repositoriesRouter.delete(
  '/repos/:repoId',
  authenticate,
  requireRepositoryAccess('manage'),
  async (req: AuthedRequest, res: Response) => {
    const repoId = String(req.params.repoId);

    const existing = await withRlsTransaction(req.auth!, (tx) =>
      tx.repository.findUnique({ where: { id: repoId } })
    );
    if (!existing) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    await withRlsTransaction(req.auth!, async (tx) => {
      await tx.auditLog.create({
        data: {
          ownerId: existing.ownerId,
          organizationId: existing.organizationId,
          action: 'repository_deleted',
          actorId: req.auth!.userId,
          actorName: req.auth!.name,
          detail: `Deleted repository "${existing.name}" (${existing.totalFiles} files).`,
        },
      });
      await tx.repository.delete({ where: { id: repoId } });
    });

    if (existing.storagePrefix) {
      await deleteObjectPrefix(existing.storagePrefix);
    }

    res.json({ ok: true, deletedRepoId: repoId });
  }
);

repositoriesRouter.post(
  '/repos/:repoId/share',
  authenticate,
  requireRepositoryAccess('manage'),
  async (req: AuthedRequest, res: Response) => {
    const repoId = String(req.params.repoId);
    const email = String(req.body?.email || '').trim().toLowerCase();
    const roleRaw = req.body?.role || 'VIEWER';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Provide a valid collaborator email address.' });
      return;
    }
    if (!isValidSystemRole(roleRaw) || roleRaw === 'PLATFORM_ADMIN') {
      res.status(400).json({ error: 'Share role must be VIEWER, REVIEWER, DEVELOPER, or ORG_ADMIN.' });
      return;
    }

    const prisma = getPrisma();
    const targetUser = await prisma.user.findUnique({ where: { email } });
    if (!targetUser || !targetUser.emailVerified) {
      res.status(404).json({
        error: 'No verified CodePilot AI user found with that email address.',
      });
      return;
    }

    if (targetUser.id === req.auth!.userId) {
      res.status(400).json({ error: 'You already own or manage this repository.' });
      return;
    }

    const share = await withRlsTransaction(req.auth!, async (tx) => {
      const s = await tx.repositoryShare.upsert({
        where: {
          repositoryId_sharedWithUserId: {
            repositoryId: repoId,
            sharedWithUserId: targetUser.id,
          },
        },
        update: { role: roleRaw as SystemRole },
        create: {
          repositoryId: repoId,
          sharedWithUserId: targetUser.id,
          role: roleRaw as SystemRole,
          grantedById: req.auth!.userId,
        },
        include: {
          sharedWith: { select: { id: true, name: true, email: true } },
        },
      });
      await tx.auditLog.create({
        data: {
          ownerId: req.auth!.userId,
          organizationId: req.auth!.organizationId,
          repositoryId: repoId,
          action: 'repository_shared',
          actorId: req.auth!.userId,
          actorName: req.auth!.name,
          detail: `Shared repository with ${targetUser.email} as ${roleRaw}.`,
        },
      });
      return s;
    });

    res.status(201).json({
      share: {
        id: share.id,
        role: share.role,
        userId: share.sharedWith.id,
        name: share.sharedWith.name,
        email: share.sharedWith.email,
      },
    });
  }
);

repositoriesRouter.delete(
  '/repos/:repoId/share/:shareId',
  authenticate,
  requireRepositoryAccess('manage'),
  async (req: AuthedRequest, res: Response) => {
    const repoId = String(req.params.repoId);
    const shareId = String(req.params.shareId);
    await withRlsTransaction(req.auth!, (tx) =>
      tx.repositoryShare.deleteMany({
        where: { id: shareId, repositoryId: repoId },
      })
    );
    res.json({ ok: true });
  }
);

repositoriesRouter.get(
  '/repos/:repoId/files/download',
  authenticate,
  requireRepositoryAccess('read'),
  async (req: AuthedRequest, res: Response) => {
    const repoId = String(req.params.repoId);
    const safePath = sanitizeRepoPath(String(req.query.path || ''));
    if (!safePath) {
      res.status(400).json({ error: 'Valid relative file path is required.' });
      return;
    }

    const fileRecord = await withRlsTransaction(req.auth!, (tx) =>
      tx.repositoryFile.findUnique({
        where: { repositoryId_filePath: { repositoryId: repoId, filePath: safePath } },
      })
    );
    if (!fileRecord) {
      res.status(404).json({ error: 'File not found in repository.' });
      return;
    }

    const buf = await getObjectBuffer(fileRecord.storageReference);
    const safeDownloadName = path.posix.basename(fileRecord.fileName).replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', fileRecord.mimeType || 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
    res.send(buf);
  }
);

repositoriesRouter.post(
  '/repos/:repoId/analyze',
  authenticate,
  requireRepositoryAccess('read'),
  async (req: AuthedRequest, res: Response) => {
    const repoId = String(req.params.repoId);
    const t0 = performance.now();

    const files = await withRlsTransaction(req.auth!, (tx) =>
      tx.repositoryFile.findMany({
        where: { repositoryId: repoId },
      })
    );
    if (files.length === 0) {
      res.status(400).json({ error: 'Repository has no files to analyze.' });
      return;
    }

    const updatedRepo = await withRlsTransaction(req.auth!, async (tx) => {
      const repoBefore = await tx.repository.findUnique({ where: { id: repoId } });
      if (!repoBefore) return null;

      for (const f of files) {
        const content = await getObjectText(f.storageReference);
        const analysis = await analyzeFileSource(content, f.filePath);

        await tx.repositoryFile.update({
          where: { id: f.id },
          data: {
            language: analysis.language,
            loc: analysis.loc,
            astNodesCount: analysis.astNodesCount,
            avgComplexity: analysis.avgComplexity,
            maintainabilityIndex: analysis.maintainabilityIndex,
          },
        });

        await tx.repositoryAnalysis.upsert({
          where: { fileId: f.id },
          update: {
            loc: analysis.loc,
            astNodesCount: analysis.astNodesCount,
            maxDepth: analysis.maxDepth,
            parseLatencyMs: analysis.parseLatencyMs,
            avgComplexity: analysis.avgComplexity,
            duplicationPct: analysis.duplicationPct,
            maintainabilityIndex: analysis.maintainabilityIndex,
            capabilityTier: analysis.capabilityTier,
            capabilityLabel: analysis.capabilityLabel,
            syntaxErrors: analysis.syntaxErrors as unknown as Prisma.InputJsonValue,
            diagnostics: analysis.diagnostics as unknown as Prisma.InputJsonValue,
            findings: analysis.findings as unknown as Prisma.InputJsonValue,
            nodes: analysis.nodes as unknown as Prisma.InputJsonValue,
          },
          create: {
            repositoryId: repoId,
            fileId: f.id,
            loc: analysis.loc,
            astNodesCount: analysis.astNodesCount,
            maxDepth: analysis.maxDepth,
            parseLatencyMs: analysis.parseLatencyMs,
            avgComplexity: analysis.avgComplexity,
            duplicationPct: analysis.duplicationPct,
            maintainabilityIndex: analysis.maintainabilityIndex,
            capabilityTier: analysis.capabilityTier,
            capabilityLabel: analysis.capabilityLabel,
            syntaxErrors: analysis.syntaxErrors as unknown as Prisma.InputJsonValue,
            diagnostics: analysis.diagnostics as unknown as Prisma.InputJsonValue,
            findings: analysis.findings as unknown as Prisma.InputJsonValue,
            nodes: analysis.nodes as unknown as Prisma.InputJsonValue,
          },
        });
      }

      const refreshed = await recomputeRepositoryMetricsInTx(tx, repoId);
      if (refreshed) {
        await tx.analysisRun.create({
          data: {
            id: `RUN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            ownerId: repoBefore.ownerId,
            organizationId: repoBefore.organizationId,
            repositoryId: repoId,
            repoName: refreshed.name,
            trigger: 'Manual Full Repository Scan',
            status: refreshed.issuesCount > 0 ? 'Issues Flagged' : 'Passed',
            qualityBefore: repoBefore.qualityScore,
            qualityAfter: refreshed.qualityScore,
            issuesFound: refreshed.issuesCount,
            astNodes: refreshed.astNodesCount,
            durationSec: Number(((performance.now() - t0) / 1000).toFixed(2)),
            summary: `Re-analyzed ${files.length} files (${refreshed.astNodesCount} AST nodes, ${refreshed.issuesCount} findings).`,
          },
        });
      }
      return refreshed;
    });

    res.json({
      ok: true,
      repo: updatedRepo ? formatRepositorySummaryForClient(updatedRepo) : null,
    });
  }
);

repositoriesRouter.put(
  '/repos/:repoId/file',
  authenticate,
  requirePermission('repo:edit'),
  requireRepositoryAccess('edit'),
  async (req: AuthedRequest, res: Response) => {
    const repoId = String(req.params.repoId);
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

    const byteSize = Buffer.byteLength(content, 'utf8');
    if (byteSize > UPLOAD_LIMITS.MAX_FILE_BYTES) {
      res.status(413).json({ error: 'File exceeds 2 MB maximum file size.' });
      return;
    }

    const analysis = await analyzeFileSource(content, safePath);

    const result = await withRlsTransaction(req.auth!, async (tx) => {
      const repo = await tx.repository.findUnique({ where: { id: repoId } });
      if (!repo) return null;

      const prefix = repo.storagePrefix || `repos/${repo.ownerId}/${repo.id}`;
      const existingFile = await tx.repositoryFile.findUnique({
        where: { repositoryId_filePath: { repositoryId: repo.id, filePath: safePath } },
      });

      const objMeta = await putObject(`${prefix}/files/${safePath}`, content);

      if (existingFile) {
        let prevContent = '';
        try {
          prevContent = await getObjectText(existingFile.storageReference);
        } catch {
          prevContent = '';
        }

        if (prevContent !== content) {
          const existingSnapCount = await tx.codeVersion.count({
            where: { repositoryId: repo.id, filePath: safePath },
          });
          if (existingSnapCount === 0 && prevContent) {
            const origVerId = `ver-${crypto.randomBytes(5).toString('hex')}`;
            const origMeta = await putObject(`${prefix}/versions/${origVerId}/${safePath}`, prevContent);
            await tx.codeVersion.create({
              data: {
                id: origVerId,
                ownerId: repo.ownerId,
                organizationId: repo.organizationId,
                repositoryId: repo.id,
                filePath: safePath,
                source: 'original',
                authorName: req.auth!.name,
                authorId: req.auth!.userId,
                summary: `Original baseline before manual edit to ${safePath}.`,
                storageReference: origMeta.reference,
                checksumSha256: origMeta.checksumSha256,
                sizeBytes: origMeta.sizeBytes,
              },
            });
          }

          const saveVerId = `ver-${crypto.randomBytes(5).toString('hex')}`;
          const saveMeta = await putObject(`${prefix}/versions/${saveVerId}/${safePath}`, content);
          await tx.codeVersion.create({
            data: {
              id: saveVerId,
              ownerId: repo.ownerId,
              organizationId: repo.organizationId,
              repositoryId: repo.id,
              filePath: safePath,
              source: 'manual_save',
              authorName: req.auth!.name,
              authorId: req.auth!.userId,
              summary:
                typeof summary === 'string' && summary.trim()
                  ? summary.trim()
                  : 'Manual save in Monaco workspace',
              storageReference: saveMeta.reference,
              checksumSha256: saveMeta.checksumSha256,
              sizeBytes: saveMeta.sizeBytes,
            },
          });
        }
      } else {
        const createVerId = `ver-${crypto.randomBytes(5).toString('hex')}`;
        const createMeta = await putObject(`${prefix}/versions/${createVerId}/${safePath}`, content);
        await tx.codeVersion.create({
          data: {
            id: createVerId,
            ownerId: repo.ownerId,
            organizationId: repo.organizationId,
            repositoryId: repo.id,
            filePath: safePath,
            source: 'manual_save',
            authorName: req.auth!.name,
            authorId: req.auth!.userId,
            summary: `Created file ${safePath} in workspace`,
            storageReference: createMeta.reference,
            checksumSha256: createMeta.checksumSha256,
            sizeBytes: createMeta.sizeBytes,
          },
        });
      }

      const folderPath = path.posix.dirname(safePath) === '.' ? '' : path.posix.dirname(safePath);
      const savedFile = await tx.repositoryFile.upsert({
        where: { repositoryId_filePath: { repositoryId: repo.id, filePath: safePath } },
        update: {
          language: analysis.language,
          sizeBytes: objMeta.sizeBytes,
          checksumSha256: objMeta.checksumSha256,
          storageReference: objMeta.reference,
          storageProvider: objMeta.provider,
          loc: analysis.loc,
          astNodesCount: analysis.astNodesCount,
          avgComplexity: analysis.avgComplexity,
          maintainabilityIndex: analysis.maintainabilityIndex,
        },
        create: {
          repositoryId: repo.id,
          filePath: safePath,
          folderPath,
          fileName: path.posix.basename(safePath),
          extension: path.posix.extname(safePath).toLowerCase(),
          language: analysis.language,
          sizeBytes: objMeta.sizeBytes,
          checksumSha256: objMeta.checksumSha256,
          storageReference: objMeta.reference,
          storageProvider: objMeta.provider,
          loc: analysis.loc,
          astNodesCount: analysis.astNodesCount,
          avgComplexity: analysis.avgComplexity,
          maintainabilityIndex: analysis.maintainabilityIndex,
        },
      });

      await tx.repositoryAnalysis.upsert({
        where: { fileId: savedFile.id },
        update: {
          loc: analysis.loc,
          astNodesCount: analysis.astNodesCount,
          maxDepth: analysis.maxDepth,
          parseLatencyMs: analysis.parseLatencyMs,
          avgComplexity: analysis.avgComplexity,
          duplicationPct: analysis.duplicationPct,
          maintainabilityIndex: analysis.maintainabilityIndex,
          capabilityTier: analysis.capabilityTier,
          capabilityLabel: analysis.capabilityLabel,
          syntaxErrors: analysis.syntaxErrors as unknown as Prisma.InputJsonValue,
          diagnostics: analysis.diagnostics as unknown as Prisma.InputJsonValue,
          findings: analysis.findings as unknown as Prisma.InputJsonValue,
          nodes: analysis.nodes as unknown as Prisma.InputJsonValue,
        },
        create: {
          repositoryId: repo.id,
          fileId: savedFile.id,
          loc: analysis.loc,
          astNodesCount: analysis.astNodesCount,
          maxDepth: analysis.maxDepth,
          parseLatencyMs: analysis.parseLatencyMs,
          avgComplexity: analysis.avgComplexity,
          duplicationPct: analysis.duplicationPct,
          maintainabilityIndex: analysis.maintainabilityIndex,
          capabilityTier: analysis.capabilityTier,
          capabilityLabel: analysis.capabilityLabel,
          syntaxErrors: analysis.syntaxErrors as unknown as Prisma.InputJsonValue,
          diagnostics: analysis.diagnostics as unknown as Prisma.InputJsonValue,
          findings: analysis.findings as unknown as Prisma.InputJsonValue,
          nodes: analysis.nodes as unknown as Prisma.InputJsonValue,
        },
      });

      const refreshedRepo = await recomputeRepositoryMetricsInTx(tx, repo.id);
      await tx.auditLog.create({
        data: {
          ownerId: repo.ownerId,
          organizationId: repo.organizationId,
          repositoryId: repo.id,
          action: 'file_saved',
          actorId: req.auth!.userId,
          actorName: req.auth!.name,
          detail: `Saved ${safePath} in ${repo.name} (quality ${refreshedRepo?.qualityScore ?? repo.qualityScore}/100).`,
        },
      });

      const allFiles = await tx.repositoryFile.findMany({
        where: { repositoryId: repo.id },
        include: { analyses: true },
        orderBy: { filePath: 'asc' },
      });
      return { repo: refreshedRepo || repo, allFiles };
    });

    if (!result) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    const hydratedFiles = await Promise.all(
      result.allFiles.map((f) => hydrateRepositoryFileForClient(f))
    );

    res.json({
      repo: {
        ...formatRepositorySummaryForClient(result.repo),
        files: hydratedFiles,
      },
      analysis,
    });
  }
);

repositoriesRouter.get(
  '/repos/:repoId/versions',
  authenticate,
  requireRepositoryAccess('read'),
  async (req: AuthedRequest, res: Response) => {
    const repoId = String(req.params.repoId);
    const filePathFilter =
      typeof req.query.filePath === 'string' ? req.query.filePath.trim() : '';

    const data = await withRlsTransaction(req.auth!, async (tx) => {
      const versions = await tx.codeVersion.findMany({
        where: {
          repositoryId: repoId,
          ...(filePathFilter ? { filePath: filePathFilter } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      const auditEvents = await tx.auditLog.findMany({
        where: {
          OR: [{ repositoryId: repoId }, { repositoryId: null }],
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return { versions, auditEvents };
    });

    const hydratedVersions = await Promise.all(
      data.versions.map(async (v) => {
        let content = '';
        try {
          content = await getObjectText(v.storageReference);
        } catch {
          content = '// Version snapshot content unavailable.';
        }
        return {
          id: v.id,
          repoId: v.repositoryId,
          filePath: v.filePath,
          content,
          source: v.source,
          authorName: v.authorName,
          summary: v.summary,
          agentName: v.agentName || undefined,
          patchId: v.patchId || undefined,
          createdAt: v.createdAt.toISOString(),
        };
      })
    );

    res.json({
      versions: hydratedVersions,
      auditEvents: data.auditEvents.map((a) => ({
        id: a.id,
        repoId: a.repositoryId,
        action: a.action,
        actorName: a.actorName,
        detail: a.detail,
        timestamp: a.createdAt.toISOString(),
      })),
    });
  }
);

repositoriesRouter.post(
  '/repos/:repoId/versions/restore',
  authenticate,
  requirePermission('version:restore'),
  requireRepositoryAccess('edit'),
  async (req: AuthedRequest, res: Response) => {
    const repoId = String(req.params.repoId);
    const { versionId } = req.body || {};
    if (!versionId || typeof versionId !== 'string') {
      res.status(400).json({ error: 'versionId is required.' });
      return;
    }

    const result = await withRlsTransaction(req.auth!, async (tx) => {
      const repo = await tx.repository.findUnique({ where: { id: repoId } });
      if (!repo) return { error: 'Repository not found.', status: 404 as const };

      const target = await tx.codeVersion.findFirst({
        where: { id: versionId, repositoryId: repo.id },
      });
      if (!target) {
        return { error: 'Target version snapshot not found or access denied.', status: 404 as const };
      }

      const targetContent = await getObjectText(target.storageReference);
      const existingFile = await tx.repositoryFile.findUnique({
        where: { repositoryId_filePath: { repositoryId: repo.id, filePath: target.filePath } },
      });

      const prefix = repo.storagePrefix || `repos/${repo.ownerId}/${repo.id}`;
      let currentContent: string | undefined;
      if (existingFile) {
        try {
          currentContent = await getObjectText(existingFile.storageReference);
        } catch {
          currentContent = undefined;
        }
      }

      if (currentContent !== undefined && currentContent !== targetContent) {
        const backupId = `ver-${crypto.randomBytes(5).toString('hex')}`;
        const backupMeta = await putObject(
          `${prefix}/versions/${backupId}/${target.filePath}`,
          currentContent
        );
        await tx.codeVersion.create({
          data: {
            id: backupId,
            ownerId: repo.ownerId,
            organizationId: repo.organizationId,
            repositoryId: repo.id,
            filePath: target.filePath,
            source: 'restore',
            authorName: req.auth!.name,
            authorId: req.auth!.userId,
            summary: `Pre-restore backup before rolling back to ${target.id}.`,
            storageReference: backupMeta.reference,
            checksumSha256: backupMeta.checksumSha256,
            sizeBytes: backupMeta.sizeBytes,
          },
        });
      }

      const restoredVerId = `ver-${crypto.randomBytes(5).toString('hex')}`;
      const restoredVerMeta = await putObject(
        `${prefix}/versions/${restoredVerId}/${target.filePath}`,
        targetContent
      );
      await tx.codeVersion.create({
        data: {
          id: restoredVerId,
          ownerId: repo.ownerId,
          organizationId: repo.organizationId,
          repositoryId: repo.id,
          filePath: target.filePath,
          source: 'restore',
          authorName: req.auth!.name,
          authorId: req.auth!.userId,
          summary: `Restored from snapshot ${target.id} (${target.source}: ${target.summary}).`,
          storageReference: restoredVerMeta.reference,
          checksumSha256: restoredVerMeta.checksumSha256,
          sizeBytes: restoredVerMeta.sizeBytes,
        },
      });

      const fileMeta = await putObject(`${prefix}/files/${target.filePath}`, targetContent);
      const analysis = await analyzeFileSource(targetContent, target.filePath);

      const savedFile = await tx.repositoryFile.upsert({
        where: { repositoryId_filePath: { repositoryId: repo.id, filePath: target.filePath } },
        update: {
          language: analysis.language,
          sizeBytes: fileMeta.sizeBytes,
          checksumSha256: fileMeta.checksumSha256,
          storageReference: fileMeta.reference,
          storageProvider: fileMeta.provider,
          loc: analysis.loc,
          astNodesCount: analysis.astNodesCount,
          avgComplexity: analysis.avgComplexity,
          maintainabilityIndex: analysis.maintainabilityIndex,
        },
        create: {
          repositoryId: repo.id,
          filePath: target.filePath,
          folderPath:
            path.posix.dirname(target.filePath) === '.'
              ? ''
              : path.posix.dirname(target.filePath),
          fileName: path.posix.basename(target.filePath),
          extension: path.posix.extname(target.filePath).toLowerCase(),
          language: analysis.language,
          sizeBytes: fileMeta.sizeBytes,
          checksumSha256: fileMeta.checksumSha256,
          storageReference: fileMeta.reference,
          storageProvider: fileMeta.provider,
          loc: analysis.loc,
          astNodesCount: analysis.astNodesCount,
          avgComplexity: analysis.avgComplexity,
          maintainabilityIndex: analysis.maintainabilityIndex,
        },
      });

      await tx.repositoryAnalysis.upsert({
        where: { fileId: savedFile.id },
        update: {
          loc: analysis.loc,
          astNodesCount: analysis.astNodesCount,
          maxDepth: analysis.maxDepth,
          parseLatencyMs: analysis.parseLatencyMs,
          avgComplexity: analysis.avgComplexity,
          duplicationPct: analysis.duplicationPct,
          maintainabilityIndex: analysis.maintainabilityIndex,
          capabilityTier: analysis.capabilityTier,
          capabilityLabel: analysis.capabilityLabel,
          syntaxErrors: analysis.syntaxErrors as unknown as Prisma.InputJsonValue,
          diagnostics: analysis.diagnostics as unknown as Prisma.InputJsonValue,
          findings: analysis.findings as unknown as Prisma.InputJsonValue,
          nodes: analysis.nodes as unknown as Prisma.InputJsonValue,
        },
        create: {
          repositoryId: repo.id,
          fileId: savedFile.id,
          loc: analysis.loc,
          astNodesCount: analysis.astNodesCount,
          maxDepth: analysis.maxDepth,
          parseLatencyMs: analysis.parseLatencyMs,
          avgComplexity: analysis.avgComplexity,
          duplicationPct: analysis.duplicationPct,
          maintainabilityIndex: analysis.maintainabilityIndex,
          capabilityTier: analysis.capabilityTier,
          capabilityLabel: analysis.capabilityLabel,
          syntaxErrors: analysis.syntaxErrors as unknown as Prisma.InputJsonValue,
          diagnostics: analysis.diagnostics as unknown as Prisma.InputJsonValue,
          findings: analysis.findings as unknown as Prisma.InputJsonValue,
          nodes: analysis.nodes as unknown as Prisma.InputJsonValue,
        },
      });

      const qualityBefore = repo.qualityScore;
      const refreshedRepo = (await recomputeRepositoryMetricsInTx(tx, repo.id)) || repo;

      await tx.analysisRun.create({
        data: {
          id: `RUN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          ownerId: repo.ownerId,
          organizationId: repo.organizationId,
          repositoryId: repo.id,
          repoName: repo.name,
          trigger: `Version Restore (${target.filePath})`,
          status: analysis.syntaxErrors.length === 0 ? 'Passed' : 'Issues Flagged',
          qualityBefore,
          qualityAfter: refreshedRepo.qualityScore,
          issuesFound: refreshedRepo.issuesCount,
          astNodes: refreshedRepo.astNodesCount,
          durationSec: 0.4,
          summary: `Restored ${target.filePath} to version ${target.id} and ran post-restore AST validation.`,
        },
      });

      await tx.auditLog.create({
        data: {
          ownerId: repo.ownerId,
          organizationId: repo.organizationId,
          repositoryId: repo.id,
          action: 'version_restored',
          actorId: req.auth!.userId,
          actorName: req.auth!.name,
          detail: `Restored ${target.filePath} to snapshot ${target.id}.`,
        },
      });

      const allFiles = await tx.repositoryFile.findMany({
        where: { repositoryId: repo.id },
        include: { analyses: true },
        orderBy: { filePath: 'asc' },
      });

      return {
        status: 200 as const,
        restoredFilePath: target.filePath,
        content: targetContent,
        analysis,
        repo: refreshedRepo,
        allFiles,
      };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    const hydratedFiles = await Promise.all(
      result.allFiles.map((f) => hydrateRepositoryFileForClient(f))
    );

    res.json({
      ok: true,
      restoredFilePath: result.restoredFilePath,
      content: result.content,
      analysis: result.analysis,
      repo: {
        ...formatRepositorySummaryForClient(result.repo),
        files: hydratedFiles,
      },
    });
  }
);
