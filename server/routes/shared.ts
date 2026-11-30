import type {BranchAccessMode, PublicUser} from '../../src/types/index.ts';
import {getDb} from '../db/store.ts';
import {getUserAllowedBranchIds, hasAllBranchAccess} from '../middleware/auth.ts';

export function sanitizeUser(user: ReturnType<typeof getDb>['users'][number]): PublicUser {
  const db = getDb();
  const role = db.roles.find((r) => r.id === user.roleId && !r.deletedAt);
  const branch = db.branches.find((b) => b.id === user.branchId && !b.deletedAt);
  const {passwordHash: _pw, ...rest} = user;
  const effectiveMode: BranchAccessMode = hasAllBranchAccess(
    {roleId: user.roleId, roleName: role?.name, branchAccessMode: user.branchAccessMode},
    db
  )
    ? 'ALL'
    : user.branchAccessMode || 'SINGLE';
  const sanitized: PublicUser = {
    ...rest,
    branchAccessMode: effectiveMode,
    roleName: role?.name || 'Unknown',
    branchName: branch?.name || 'All Branches',
    permissions: role?.permissions,
  };
  sanitized.allowedBranchIds = getUserAllowedBranchIds(sanitized, db);
  return sanitized;
}
