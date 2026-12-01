import type { NextFunction, Response } from 'express';
import type { AuthedRequest } from './authenticate.js';
import { ensureUserOrganizationAndActivation } from '../services/workspaceService.js';

export async function requireOrganization(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!req.auth.organizationId) {
    const org = await ensureUserOrganizationAndActivation(req.auth.userId);
    if (!org && req.auth.role !== 'PLATFORM_ADMIN') {
      res.status(403).json({ error: 'User is not assigned to an active organization.' });
      return;
    }
    if (org) {
      req.auth.organizationId = org.id;
    }
  }
  next();
}
