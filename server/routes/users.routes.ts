import express, { type Response } from 'express';
import { authenticate, type AuthedRequest } from '../middleware/authenticate.js';
import { getPrisma, withRlsTransaction } from '../services/prisma.js';
import { serializeClientUser } from '../services/authService.js';
import { slugify } from '../services/workspaceService.js';

export const usersRouter = express.Router();

const DEFAULT_PREFERENCES = {
  keymap: 'vscode',
  diffMode: 'split',
  consensusPct: 92,
  z3Timeout: 4500,
  notifications: {
    cveAlerts: true,
    prSynthesized: true,
    weeklyDigest: true,
    swarmFailure: true,
  },
};

usersRouter.get('/auth/profile', authenticate, async (req: AuthedRequest, res: Response) => {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: req.auth!.userId },
    include: { organization: true },
  });
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: serializeClientUser(user) });
});

usersRouter.put('/auth/profile', authenticate, async (req: AuthedRequest, res: Response) => {
  const { name, role, organization, stackTags } = req.body || {};
  const prisma = getPrisma();
  const current = await prisma.user.findUnique({
    where: { id: req.auth!.userId },
    include: { organization: true },
  });
  if (!current) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  // Strictly forbid role / plan self-escalation from client payload.
  const nextData: {
    name?: string;
    engineeringTitle?: string;
    stackTags?: string[];
  } = {};

  if (typeof name === 'string' && name.trim().length >= 2) {
    nextData.name = name.trim().slice(0, 100);
  }
  if (typeof role === 'string' && role.trim()) {
    nextData.engineeringTitle = role.trim().slice(0, 80);
  }
  if (Array.isArray(stackTags)) {
    nextData.stackTags = stackTags
      .filter((t) => typeof t === 'string' && t.trim())
      .map((t) => String(t).trim().slice(0, 32))
      .slice(0, 12);
  }

  if (typeof organization === 'string' && organization.trim() && current.organizationId) {
    const cleanOrgName = organization.trim().slice(0, 64);
    if (req.auth!.role === 'PLATFORM_ADMIN' || req.auth!.role === 'ORG_ADMIN' || req.auth!.role === 'DEVELOPER') {
      await prisma.organization
        .update({
          where: { id: current.organizationId },
          data: {
            name: cleanOrgName,
            slug: `${slugify(cleanOrgName, 'workspace')}-${current.organizationId.slice(-4)}`,
          },
        })
        .catch(() => {});
    }
  }

  const updated = await prisma.user.update({
    where: { id: current.id },
    data: nextData,
    include: { organization: true },
  });

  res.json({ user: serializeClientUser(updated) });
});

usersRouter.get('/auth/preferences', authenticate, async (req: AuthedRequest, res: Response) => {
  const prefs = await withRlsTransaction(req.auth!, (tx) =>
    tx.userPreference.findUnique({ where: { userId: req.auth!.userId } })
  );
  res.json({ preferences: prefs || DEFAULT_PREFERENCES });
});

usersRouter.put('/auth/preferences', authenticate, async (req: AuthedRequest, res: Response) => {
  const { keymap, diffMode, consensusPct, z3Timeout, notifications } = req.body || {};

  const saved = await withRlsTransaction(req.auth!, async (tx) => {
    const current = await tx.userPreference.findUnique({ where: { userId: req.auth!.userId } });
    const baseNotif =
      (current?.notifications as Record<string, boolean> | undefined) ||
      DEFAULT_PREFERENCES.notifications;

    const next = {
      keymap:
        keymap === 'vim' || keymap === 'emacs' || keymap === 'vscode'
          ? keymap
          : current?.keymap || 'vscode',
      diffMode:
        diffMode === 'split' || diffMode === 'unified'
          ? diffMode
          : current?.diffMode || 'split',
      consensusPct:
        typeof consensusPct === 'number'
          ? Math.min(100, Math.max(75, Math.round(consensusPct)))
          : current?.consensusPct ?? 92,
      z3Timeout:
        typeof z3Timeout === 'number'
          ? Math.min(60000, Math.max(500, Math.round(z3Timeout)))
          : current?.z3Timeout ?? 4500,
      notifications:
        notifications && typeof notifications === 'object'
          ? {
              cveAlerts: Boolean(notifications.cveAlerts),
              prSynthesized: Boolean(notifications.prSynthesized),
              weeklyDigest: Boolean(notifications.weeklyDigest),
              swarmFailure: Boolean(notifications.swarmFailure),
            }
          : baseNotif,
    };

    return tx.userPreference.upsert({
      where: { userId: req.auth!.userId },
      update: next,
      create: {
        userId: req.auth!.userId,
        ...next,
      },
    });
  });

  res.json({ preferences: saved });
});

usersRouter.get('/users/sessions', authenticate, async (req: AuthedRequest, res: Response) => {
  const prisma = getPrisma();
  const sessions = await prisma.session.findMany({
    where: {
      userId: req.auth!.userId,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      ipAddress: true,
      userAgent: true,
      createdAt: true,
      expiresAt: true,
    },
  });

  res.json({
    sessions: sessions.map((s) => ({
      id: s.id,
      current: s.id === req.auth!.sessionId,
      device: s.userAgent || 'Authenticated Browser Session',
      ipAddress: s.ipAddress || 'Private Enclave',
      createdAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
    })),
  });
});

usersRouter.delete('/users/sessions/:sessionId', authenticate, async (req: AuthedRequest, res: Response) => {
  const prisma = getPrisma();
  await prisma.session.deleteMany({
    where: {
      id: String(req.params.sessionId),
      userId: req.auth!.userId,
    },
  });
  res.json({ ok: true });
});
