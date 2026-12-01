import { type SystemRole } from '@prisma/client';

export const ADMIN_BOOTSTRAP_EMAIL = 'is.that.pushkar01@gmail.com';

export type AppPermission =
  | 'repo:read'
  | 'repo:create'
  | 'repo:edit'
  | 'repo:delete'
  | 'repo:share'
  | 'patch:run_ai'
  | 'patch:approve'
  | 'version:restore'
  | 'admin:org_manage'
  | 'admin:platform_manage';

const ROLE_PERMISSIONS: Record<SystemRole, ReadonlySet<AppPermission>> = {
  PLATFORM_ADMIN: new Set<AppPermission>([
    'repo:read',
    'repo:create',
    'repo:edit',
    'repo:delete',
    'repo:share',
    'patch:run_ai',
    'patch:approve',
    'version:restore',
    'admin:org_manage',
    'admin:platform_manage',
  ]),
  ORG_ADMIN: new Set<AppPermission>([
    'repo:read',
    'repo:create',
    'repo:edit',
    'repo:delete',
    'repo:share',
    'patch:run_ai',
    'patch:approve',
    'version:restore',
    'admin:org_manage',
  ]),
  DEVELOPER: new Set<AppPermission>([
    'repo:read',
    'repo:create',
    'repo:edit',
    'repo:delete',
    'repo:share',
    'patch:run_ai',
    'patch:approve',
    'version:restore',
  ]),
  REVIEWER: new Set<AppPermission>([
    'repo:read',
    'patch:approve',
  ]),
  VIEWER: new Set<AppPermission>([
    'repo:read',
  ]),
};

export function hasRolePermission(role: SystemRole, permission: AppPermission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function getRolePermissionList(role: SystemRole): AppPermission[] {
  return Array.from(ROLE_PERMISSIONS[role] ?? ROLE_PERMISSIONS.VIEWER);
}

export function resolveServerAssignedRole(
  email: string,
  emailVerified: boolean,
  existingRole?: SystemRole | null
): SystemRole {
  const normalized = email.trim().toLowerCase();
  if (emailVerified && normalized === ADMIN_BOOTSTRAP_EMAIL) {
    return 'PLATFORM_ADMIN';
  }
  if (existingRole && existingRole !== 'PLATFORM_ADMIN') {
    return existingRole;
  }
  return 'DEVELOPER';
}

export function isValidSystemRole(value: unknown): value is SystemRole {
  return (
    value === 'PLATFORM_ADMIN' ||
    value === 'ORG_ADMIN' ||
    value === 'DEVELOPER' ||
    value === 'REVIEWER' ||
    value === 'VIEWER'
  );
}

export function mapRoleForClient(role: SystemRole) {
  return {
    role,
    isAdmin: role === 'PLATFORM_ADMIN' || role === 'ORG_ADMIN',
    canUploadRepo: hasRolePermission(role, 'repo:create'),
    canEditFiles: hasRolePermission(role, 'repo:edit'),
    canApprovePatches: hasRolePermission(role, 'patch:approve'),
    canManageOrg: hasRolePermission(role, 'admin:org_manage'),
    canManagePlatform: hasRolePermission(role, 'admin:platform_manage'),
  };
}
