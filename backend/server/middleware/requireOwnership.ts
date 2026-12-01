import type { NextFunction, Response } from 'express';
import type { AuthedRequest } from './authenticate.js';
import { withRlsTransaction } from '../services/prisma.js';

export type RepoAccessMode = 'read' | 'edit' | 'approve' | 'manage';

export function requireRepositoryAccess(
  mode: RepoAccessMode,
  paramOrBodyKey: 'params.repoId' | 'body.repoId' = 'params.repoId'
) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const repoId =
      paramOrBodyKey === 'body.repoId'
        ? String(req.body?.repoId || '').trim()
        : String(req.params.repoId || '').trim();

    if (!repoId) {
      res.status(400).json({ error: 'Repository ID is required.' });
      return;
    }

    try {
      const repo = await withRlsTransaction(req.auth, async (tx) =>
        tx.repository.findUnique({
          where: { id: repoId },
          include: {
            shares: {
              where: { sharedWithUserId: req.auth!.userId },
            },
          },
        })
      );

      if (!repo) {
        res.status(404).json({ error: 'Repository not found or access denied.' });
        return;
      }

      const isPlatformAdmin = req.auth.role === 'PLATFORM_ADMIN';
      const isOrgAdmin =
        req.auth.role === 'ORG_ADMIN' &&
        Boolean(repo.organizationId) &&
        repo.organizationId === req.auth.organizationId;
      const isOwner = repo.ownerId === req.auth.userId;
      const share = repo.shares[0];

      if (isPlatformAdmin || isOrgAdmin || isOwner) {
        if (mode === 'edit' && req.auth.role === 'VIEWER') {
          res.status(403).json({ error: 'VIEWER role cannot modify repository files.' });
          return;
        }
        next();
        return;
      }

      if (!share) {
        res.status(403).json({ error: 'Access denied to this repository.' });
        return;
      }

      if (mode === 'read') {
        next();
        return;
      }
      if (mode === 'approve' && (share.role === 'REVIEWER' || share.role === 'DEVELOPER' || share.role === 'ORG_ADMIN')) {
        next();
        return;
      }
      if (mode === 'edit' && (share.role === 'DEVELOPER' || share.role === 'ORG_ADMIN')) {
        next();
        return;
      }

      res.status(403).json({
        error: `Shared repository role (${share.role}) does not permit "${mode}" operations.`,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Repository authorization check failed.',
      });
    }
  };
}
