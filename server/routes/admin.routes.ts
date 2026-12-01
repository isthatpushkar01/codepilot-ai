import express, { type Response } from 'express';
import { authenticate, type AuthedRequest } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { getPrisma, withRlsTransaction } from '../services/prisma.js';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  isValidSystemRole,
} from '../services/authorizationService.js';

export const adminRouter = express.Router();

adminRouter.use('/admin', authenticate, requireRole('PLATFORM_ADMIN', 'ORG_ADMIN'));

adminRouter.get('/admin/users', async (req: AuthedRequest, res: Response) => {
  const prisma = getPrisma();
  const isPlatform = req.auth!.role === 'PLATFORM_ADMIN';

  const users = await prisma.user.findMany({
    where: isPlatform
      ? {}
      : { organizationId: req.auth!.organizationId || '__none__' },
    include: { organization: true },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  res.json({
    users: users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      systemRole: u.role,
      accountStatus: u.accountStatus,
      emailVerified: u.emailVerified,
      organizationId: u.organizationId,
      organizationName: u.organization?.name || 'Unassigned',
      createdAt: u.createdAt.toISOString(),
    })),
  });
});

adminRouter.patch('/admin/users/:userId/role', async (req: AuthedRequest, res: Response) => {
  const targetUserId = String(req.params.userId);
  const { role } = req.body || {};
  if (!isValidSystemRole(role)) {
    res.status(400).json({ error: 'Invalid RBAC role specified.' });
    return;
  }

  const prisma = getPrisma();
  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (req.auth!.role !== 'PLATFORM_ADMIN') {
    if (target.organizationId !== req.auth!.organizationId) {
      res.status(403).json({ error: 'ORG_ADMIN can only manage users within their organization.' });
      return;
    }
    if (role === 'PLATFORM_ADMIN' || target.role === 'PLATFORM_ADMIN') {
      res.status(403).json({ error: 'Only PLATFORM_ADMIN can grant or modify PLATFORM_ADMIN privileges.' });
      return;
    }
  }

  if (target.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL && role !== 'PLATFORM_ADMIN') {
    res.status(400).json({ error: 'Primary bootstrap PLATFORM_ADMIN role cannot be revoked.' });
    return;
  }

  const updated = await prisma.user.update({
    where: { id: target.id },
    data: { role },
  });

  if (updated.organizationId) {
    await withRlsTransaction(req.auth!, (tx) =>
      tx.organizationMember.updateMany({
        where: { userId: updated.id, organizationId: updated.organizationId! },
        data: { role },
      })
    );
  }

  await withRlsTransaction(req.auth!, (tx) =>
    tx.auditLog.create({
      data: {
        ownerId: updated.id,
        organizationId: updated.organizationId,
        action: 'rbac_role_updated',
        actorId: req.auth!.userId,
        actorName: req.auth!.name,
        detail: `Updated ${updated.email} role to ${role}.`,
      },
    })
  );

  res.json({
    ok: true,
    user: { id: updated.id, email: updated.email, systemRole: updated.role },
  });
});

adminRouter.patch('/admin/users/:userId/status', async (req: AuthedRequest, res: Response) => {
  const targetUserId = String(req.params.userId);
  const { accountStatus } = req.body || {};
  if (accountStatus !== 'ACTIVE' && accountStatus !== 'SUSPENDED') {
    res.status(400).json({ error: 'accountStatus must be ACTIVE or SUSPENDED.' });
    return;
  }

  const prisma = getPrisma();
  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (
    req.auth!.role !== 'PLATFORM_ADMIN' &&
    target.organizationId !== req.auth!.organizationId
  ) {
    res.status(403).json({ error: 'Cannot manage users outside your organization.' });
    return;
  }

  if (target.id === req.auth!.userId) {
    res.status(400).json({ error: 'You cannot suspend your own active admin session.' });
    return;
  }

  const updated = await prisma.user.update({
    where: { id: target.id },
    data: { accountStatus },
  });

  if (accountStatus === 'SUSPENDED') {
    await prisma.session.deleteMany({ where: { userId: target.id } });
  }

  res.json({
    ok: true,
    user: { id: updated.id, email: updated.email, accountStatus: updated.accountStatus },
  });
});

adminRouter.get('/admin/audit-logs', async (req: AuthedRequest, res: Response) => {
  const logs = await withRlsTransaction(req.auth!, (tx) =>
    tx.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 150,
    })
  );

  res.json({
    auditEvents: logs.map((l) => ({
      id: l.id,
      ownerId: l.ownerId,
      repoId: l.repositoryId,
      action: l.action,
      actorName: l.actorName,
      detail: l.detail,
      timestamp: l.createdAt.toISOString(),
    })),
  });
});
