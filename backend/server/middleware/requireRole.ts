import type { NextFunction, Response } from 'express';
import type { SystemRole } from '@prisma/client';
import type { AuthedRequest } from './authenticate.js';
import {
  hasRolePermission,
  type AppPermission,
} from '../services/authorizationService.js';

export function requireRole(...allowedRoles: SystemRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({
        error: `Forbidden: requires role ${allowedRoles.join(' or ')}. Your role is ${req.auth.role}.`,
        code: 'INSUFFICIENT_ROLE',
      });
      return;
    }
    next();
  };
}

export function requirePermission(permission: AppPermission) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasRolePermission(req.auth.role, permission)) {
      res.status(403).json({
        error: `Forbidden: role ${req.auth.role} lacks permission "${permission}".`,
        code: 'PERMISSION_DENIED',
      });
      return;
    }
    next();
  };
}
