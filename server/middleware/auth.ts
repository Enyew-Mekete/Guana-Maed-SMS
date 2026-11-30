import type {NextFunction, Request, Response} from 'express';
import jwt from 'jsonwebtoken';
import type {
  AppDatabase,
  BranchAccessMode,
  ModuleKey,
  PublicUser,
  RolePermissions,
} from '../../src/types/index.ts';
import {getJwtSecret} from '../config/env.ts';
import {getDb} from '../db/store.ts';

export interface JwtPayload {
  userId: string;
  username: string;
  roleId: string;
  type: 'session' | 'otp_pending';
}

export interface AuthedRequest extends Request {
  authUser?: PublicUser;
  authPermissions?: RolePermissions;
}

export function signJwt(
  payload: JwtPayload,
  expiresInHours: number = 12
): string {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: `${expiresInHours}h`,
  });
}

export function verifyJwt(token: string): JwtPayload {
  return jwt.verify(token, getJwtSecret()) as JwtPayload;
}

export function parseClientMeta(req: Request) {
  const fwd = req.headers['x-forwarded-for'];
  const ipAddress =
    typeof fwd === 'string'
      ? fwd.split(',')[0].trim()
      : req.socket.remoteAddress || '127.0.0.1';
  const ua = req.headers['user-agent'] || 'Unknown Browser';

  let browserInfo = 'Web Client';
  if (ua.includes('Edg/')) browserInfo = 'Microsoft Edge';
  else if (ua.includes('Chrome/')) browserInfo = 'Google Chrome';
  else if (ua.includes('Firefox/')) browserInfo = 'Mozilla Firefox';
  else if (ua.includes('Safari/') && !ua.includes('Chrome/'))
    browserInfo = 'Apple Safari';

  let deviceInfo = 'Desktop Workstation';
  if (/Mobile|Android|iPhone/i.test(ua)) deviceInfo = 'Mobile Device';
  else if (/iPad|Tablet/i.test(ua)) deviceInfo = 'Tablet Device';

  return {
    ipAddress,
    browserInfo,
    deviceInfo,
    location: 'Addis Ababa, ET',
  };
}

export function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({error: 'Authentication required'});
    return;
  }
  const token = header.slice(7);
  try {
    const decoded = verifyJwt(token);
    if (decoded.type !== 'session') {
      res.status(401).json({error: 'OTP verification required'});
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === decoded.userId && !u.deletedAt);
    if (!user) {
      res.status(401).json({error: 'User account not found'});
      return;
    }
    if (user.status !== 'ACTIVE') {
      res.status(403).json({error: `Account is ${user.status.toLowerCase()}`});
      return;
    }
    const role = db.roles.find((r) => r.id === user.roleId && !r.deletedAt);
    if (!role) {
      res.status(403).json({error: 'Assigned role is unavailable'});
      return;
    }
    const branch = db.branches.find((b) => b.id === user.branchId && !b.deletedAt);
    const isSuper =
      user.roleId === 'role-super-admin' ||
      role.name.trim().toLowerCase() === 'super admin';
    const effectiveMode: BranchAccessMode = isSuper
      ? 'ALL'
      : user.branchAccessMode || 'SINGLE';
    const {passwordHash: _hidden, ...safeUser} = user;
    const enriched: PublicUser = {
      ...safeUser,
      branchAccessMode: effectiveMode,
      roleName: role.name,
      branchName: branch?.name || 'All Branches',
      permissions: role.permissions,
    };
    enriched.allowedBranchIds = getUserAllowedBranchIds(enriched, db);
    req.authUser = enriched;
    req.authPermissions = role.permissions;
    next();
  } catch {
    res.status(401).json({error: 'Session expired or invalid token'});
  }
}

export function requirePermission(
  moduleKey: ModuleKey,
  action: 'view' | 'create' | 'update' | 'delete' | 'export'
) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const perms = req.authPermissions;
    if (!perms || !perms.modules[moduleKey]?.[action]) {
      res.status(403).json({
        error: `Access denied: missing ${moduleKey}.${action} permission`,
      });
      return;
    }
    next();
  };
}

export function isSuperAdminUser(req: AuthedRequest): boolean {
  const user = req.authUser;
  if (!user) return false;
  return (
    user.roleId === 'role-super-admin' ||
    (user.roleName || '').trim().toLowerCase() === 'super admin'
  );
}

export function hasApprovedRequisitionPrivilege(req: AuthedRequest): boolean {
  return (
    isSuperAdminUser(req) ||
    Boolean(req.authPermissions?.special?.manageApprovedRequisitions)
  );
}

export function requireApprovedRequisitionPrivilege(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!hasApprovedRequisitionPrivilege(req)) {
    res.status(403).json({
      error:
        'Access denied: Super Admin or "Reverse & Edit Approved Stock Requests" privilege required',
    });
    return;
  }
  next();
}

export function hasAllBranchAccess(
  user: {
    roleId: string;
    roleName?: string;
    branchAccessMode?: BranchAccessMode;
  },
  db?: AppDatabase
): boolean {
  const roleName =
    user.roleName ||
    db?.roles.find((r) => r.id === user.roleId && !r.deletedAt)?.name ||
    '';
  const isSuper =
    user.roleId === 'role-super-admin' ||
    roleName.trim().toLowerCase() === 'super admin';
  return isSuper || user.branchAccessMode === 'ALL';
}

export function getUserAllowedBranchIds(
  user: {
    roleId: string;
    roleName?: string;
    branchId: string;
    branchAccessMode?: BranchAccessMode;
    allowedBranchIds?: string[];
  },
  db: AppDatabase
): string[] {
  const activeBranchIds = db.branches
    .filter((b) => !b.deletedAt)
    .map((b) => b.id);
  if (hasAllBranchAccess(user, db)) {
    return activeBranchIds;
  }
  if (user.branchAccessMode === 'SELECTED') {
    const allowed = new Set<string>();
    if (user.branchId && activeBranchIds.includes(user.branchId)) {
      allowed.add(user.branchId);
    }
    for (const id of user.allowedBranchIds || []) {
      if (activeBranchIds.includes(id)) {
        allowed.add(id);
      }
    }
    if (allowed.size > 0) {
      return Array.from(allowed);
    }
  }
  if (user.branchId && activeBranchIds.includes(user.branchId)) {
    return [user.branchId];
  }
  return activeBranchIds.slice(0, 1);
}

export function hasBranchAccess(req: AuthedRequest, branchId: string): boolean {
  const user = req.authUser;
  if (!user) return false;
  const db = getDb();
  if (hasAllBranchAccess(user, db)) return true;
  return getUserAllowedBranchIds(user, db).includes(branchId);
}

export function assertBranchAccess(
  req: AuthedRequest,
  res: Response,
  branchId: string
): boolean {
  if (hasBranchAccess(req, branchId)) return true;
  res.status(403).json({
    error:
      'Access denied: you are restricted to your assigned branch(es) and cannot operate on another branch.',
  });
  return false;
}
