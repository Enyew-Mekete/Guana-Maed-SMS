import React, {useEffect, useMemo, useState} from 'react';
import {Building2} from 'lucide-react';
import {useAuth} from '../../context/AuthContext.tsx';
import type {AlertNotification, AuditLog, Branch, Product, PublicUser} from '../../types/index.ts';

export function hasProductInBranch(
  product: {branchStocks?: Record<string, number>},
  branchId: string
): boolean {
  return Boolean(
    product.branchStocks &&
      Object.prototype.hasOwnProperty.call(product.branchStocks, branchId)
  );
}

export function extractMentionedBranchIds(
  text: string,
  branches: Branch[]
): string[] {
  const hay = text.toLowerCase();
  return branches
    .filter(
      (b) =>
        hay.includes(b.name.toLowerCase()) ||
        (b.code.length >= 2 && new RegExp(`\\b${b.code.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(hay)) ||
        hay.includes(b.id.toLowerCase())
    )
    .map((b) => b.id);
}

export function matchesAuditLogBranchScope(params: {
  log: AuditLog;
  branchFilter: string;
  hasAllBranches: boolean;
  effectiveAllowedBranchIds: Set<string>;
  branches: Branch[];
  userById: Map<string, PublicUser>;
}): boolean {
  const {log, branchFilter, hasAllBranches, effectiveAllowedBranchIds, branches, userById} = params;
  if (branchFilter === 'ALL' && hasAllBranches) return true;

  const mentionedBranchIds = extractMentionedBranchIds(
    `${log.description} ${log.impactedEntity} ${log.eventName}`,
    branches
  );
  const actor = userById.get(log.actorId);

  if (branchFilter !== 'ALL') {
    if (mentionedBranchIds.length > 0) {
      return mentionedBranchIds.includes(branchFilter);
    }
    if (!actor) return false;
    return (
      actor.branchId === branchFilter ||
      (actor.branchAccessMode === 'SELECTED' &&
        Array.isArray(actor.allowedBranchIds) &&
        actor.allowedBranchIds.includes(branchFilter))
    );
  }

  if (mentionedBranchIds.length > 0) {
    return mentionedBranchIds.some((id) => effectiveAllowedBranchIds.has(id));
  }
  if (!actor) return false;
  return (
    effectiveAllowedBranchIds.has(actor.branchId) ||
    (actor.branchAccessMode === 'SELECTED' &&
      Array.isArray(actor.allowedBranchIds) &&
      actor.allowedBranchIds.some((id) => effectiveAllowedBranchIds.has(id)))
  );
}

export function matchesAlertBranchScope(params: {
  alert: AlertNotification;
  branchFilter: string;
  hasAllBranches: boolean;
  effectiveAllowedBranchIds: Set<string>;
  branches: Branch[];
  products: Product[];
  users: PublicUser[];
}): boolean {
  const {
    alert,
    branchFilter,
    hasAllBranches,
    effectiveAllowedBranchIds,
    branches,
    products,
    users,
  } = params;
  if (branchFilter === 'ALL' && hasAllBranches) return true;

  const targetIds =
    branchFilter !== 'ALL' ? [branchFilter] : Array.from(effectiveAllowedBranchIds);
  if (targetIds.length === 0) return false;

  if (alert.branchId) {
    return targetIds.includes(alert.branchId);
  }

  const mentioned = extractMentionedBranchIds(
    `${alert.title} ${alert.message}`,
    branches
  );
  if (mentioned.length > 0) {
    return mentioned.some((id) => targetIds.includes(id));
  }

  if (alert.productId) {
    const prod = products.find((p) => p.id === alert.productId);
    if (!prod) return false;
    return targetIds.some((bid) => hasProductInBranch(prod, bid));
  }

  const hay = `${alert.title} ${alert.message}`.toLowerCase();
  const matchedUser = users.find(
    (u) =>
      hay.includes(u.username.toLowerCase()) ||
      hay.includes(u.fullName.toLowerCase())
  );
  if (matchedUser) {
    return (
      targetIds.includes(matchedUser.branchId) ||
      (matchedUser.branchAccessMode === 'SELECTED' &&
        (matchedUser.allowedBranchIds || []).some((id) => targetIds.includes(id)))
    );
  }

  return false;
}

export function formatBranchOptionLabel(branch: Branch): string {
  if (branch.isMain && !branch.name.toLowerCase().includes('head office')) {
    return `Head Office — ${branch.name}`;
  }
  return branch.name;
}

export function useBranchFilter(initialValue?: string) {
  const {allowedBranches, hasAllBranches} = useAuth();
  const canSelectAll = hasAllBranches || allowedBranches.length > 1;
  const [branchFilter, setBranchFilter] = useState<string>(() => {
    if (initialValue) return initialValue;
    return canSelectAll ? 'ALL' : allowedBranches[0]?.id || 'ALL';
  });

  useEffect(() => {
    if (!canSelectAll) {
      const onlyId = allowedBranches[0]?.id || 'ALL';
      if (branchFilter !== onlyId) {
        setBranchFilter(onlyId);
      }
      return;
    }
    if (
      branchFilter !== 'ALL' &&
      !allowedBranches.some((b) => b.id === branchFilter)
    ) {
      setBranchFilter('ALL');
    }
  }, [allowedBranches, branchFilter, canSelectAll]);

  const effectiveAllowedBranchIds = useMemo(
    () => new Set(allowedBranches.map((b) => b.id)),
    [allowedBranches]
  );

  return {
    branchFilter,
    setBranchFilter,
    allowedBranches,
    hasAllBranches,
    canSelectAll,
    effectiveAllowedBranchIds,
  };
}

interface BranchFilterSelectProps {
  value: string;
  onChange: (value: string) => void;
  branches?: Branch[];
  allLabel?: string;
  className?: string;
  ariaLabel?: string;
}

export const BranchFilterSelect: React.FC<BranchFilterSelectProps> = ({
  value,
  onChange,
  branches,
  allLabel,
  className = '',
  ariaLabel = 'Filter by branch',
}) => {
  const {allowedBranches, hasAllBranches} = useAuth();
  const list = branches ?? allowedBranches;
  const canShowAll = hasAllBranches || list.length > 1;
  const resolvedAllLabel = allLabel || (hasAllBranches ? 'All Branches' : 'All My Branches');

  if (!canShowAll && list.length === 1) {
    return (
      <div
        className={`inline-flex items-center gap-2 px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white font-medium ${className}`}
        title="Branch-scoped access"
      >
        <Building2 className="w-4 h-4 text-[#0787F5] shrink-0" />
        <span className="truncate">{formatBranchOptionLabel(list[0])}</span>
      </div>
    );
  }

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      <Building2 className="w-4 h-4 text-[#0787F5] absolute left-3 pointer-events-none" />
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30"
      >
        {canShowAll && <option value="ALL">{resolvedAllLabel}</option>}
        {list.map((b) => (
          <option key={b.id} value={b.id}>
            {formatBranchOptionLabel(b)}
          </option>
        ))}
      </select>
    </div>
  );
};
