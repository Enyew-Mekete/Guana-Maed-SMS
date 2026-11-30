import React, {useMemo, useState} from 'react';
import {Archive, Search} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, getErrorMessage} from '../lib/api.ts';
import {
  BranchFilterSelect,
  matchesAuditLogBranchScope,
  useBranchFilter,
} from '../components/ui/BranchFilterSelect.tsx';
import {ExportToolbar} from '../components/ui/ExportToolbar.tsx';
import {Modal} from '../components/ui/Modal.tsx';
import {
  TablePaginationBar,
  useTablePagination,
} from '../components/ui/TablePagination.tsx';

const LEGACY_ACTION_MAP: Record<string, string> = {
  CREATE: 'Record Created',
  UPDATE: 'Record Updated',
  SOFT_DELETE: 'Record Deleted',
  CONFIG_UPDATE: 'System Configuration Updated',
  LOGIN: 'User Login',
  LOGOUT: 'User Logout',
  STOCK_RECEIVED: 'GRN Stock Received',
  STOCK_ISSUED: 'Stock Issued / Adjusted',
  TRANSFER: 'Branch Stock Transfer',
  PRODUCTION: 'Recipe Production Batch',
  IMPORT: 'Bulk Data Import',
  RETENTION_PRUNE: 'Audit Log Pruned',
  BACKUP_EXPORT: 'Backup Exported',
  BACKUP_RESTORE: 'Backup Restored',
};

const formatActionLabel = (action: string): string =>
  LEGACY_ACTION_MAP[action] || action;

export const AuditLogsPage: React.FC = () => {
  const {data, can, refreshData} = useAuth();
  const {toast} = useToast();
  const {branchFilter, setBranchFilter, hasAllBranches, effectiveAllowedBranchIds} =
    useBranchFilter();

  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [retentionModal, setRetentionModal] = useState(false);
  const [retentionDays, setRetentionDays] = useState(
    String(data?.config?.security?.auditRetentionDays || 365)
  );
  const [saving, setSaving] = useState(false);

  const logs = data?.auditLogs || [];
  const branches = data?.branches || [];
  const users = data?.users || [];

  const userById = useMemo(() => {
    const m = new Map<string, (typeof users)[number]>();
    for (const u of users) m.set(u.id, u);
    return m;
  }, [users]);

  const modules = useMemo(
    () => Array.from(new Set(logs.map((l) => l.module))).sort(),
    [logs]
  );
  const actions = useMemo(
    () => Array.from(new Set(logs.map((l) => formatActionLabel(l.action)))).sort(),
    [logs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (
        !matchesAuditLogBranchScope({
          log: l,
          branchFilter,
          hasAllBranches,
          effectiveAllowedBranchIds,
          branches,
          userById,
        })
      ) {
        return false;
      }

      if (moduleFilter !== 'ALL' && l.module !== moduleFilter) return false;
      if (actionFilter !== 'ALL' && formatActionLabel(l.action) !== actionFilter)
        return false;
      if (!q) return true;
      return (
        l.eventId.toLowerCase().includes(q) ||
        l.eventName.toLowerCase().includes(q) ||
        formatActionLabel(l.action).toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.impactedEntity.toLowerCase().includes(q) ||
        l.ipAddress.toLowerCase().includes(q)
      );
    });
  }, [
    logs,
    branches,
    userById,
    branchFilter,
    hasAllBranches,
    effectiveAllowedBranchIds,
    search,
    moduleFilter,
    actionFilter,
  ]);

  const pagination = useTablePagination(filtered);

  const handlePrune = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post<{removed: number}>('/audit-logs/prune', {
        retentionDays: Number(retentionDays),
      });
      toast(
        'Retention Policy Applied',
        `Pruned ${res.data.removed} audit records older than ${retentionDays} days.`,
        'success'
      );
      setRetentionModal(false);
      await refreshData();
    } catch (err) {
      toast('Retention Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const exportRows = filtered.map((l) => ({
    eventId: l.eventId,
    eventName: l.eventName,
    description: l.description,
    actor: l.actorName,
    action: formatActionLabel(l.action),
    entity: l.impactedEntity,
    module: l.module,
    ip: l.ipAddress,
    device: `${l.deviceInfo} / ${l.browserInfo}`,
    location: l.location,
    timestamp: new Date(l.createdAt).toLocaleString(),
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{color: 'var(--brand-primary)'}}
          >
            Enterprise Audit Trail
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            Immutable operational & security telemetry across users, inventory, recipes, and settings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportToolbar
            filename="guansa-audit-logs"
            title="System Audit Trail"
            columns={[
              {header: 'Event ID', key: 'eventId'},
              {header: 'Event', key: 'eventName'},
              {header: 'Description', key: 'description'},
              {header: 'Actor', key: 'actor'},
              {header: 'Action', key: 'action'},
              {header: 'Entity', key: 'entity'},
              {header: 'Module', key: 'module'},
              {header: 'IP', key: 'ip'},
              {header: 'Device / Browser', key: 'device'},
              {header: 'Timestamp', key: 'timestamp'},
            ]}
            rows={exportRows}
          />
          {can('auditLogs', 'delete') && (
            <button
              type="button"
              onClick={() => setRetentionModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-[var(--brand-primary)] bg-white dark:bg-slate-900 text-black dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Archive className="w-3.5 h-3.5" />
              Retention Policy
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-black dark:text-white absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search event ID, actor, entity, IP, description..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
          />
        </div>
        <BranchFilterSelect
          value={branchFilter}
          onChange={setBranchFilter}
          className="min-w-[190px]"
        />
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
        >
          <option value="ALL">All Modules</option>
          {modules.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
        >
          <option value="ALL">All Actions</option>
          {actions.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      <TablePaginationBar
        totalItems={pagination.totalItems}
        startRecord={pagination.startRecord}
        endRecord={pagination.endRecord}
        currentPage={pagination.currentPage}
        totalPages={pagination.totalPages}
        pageSize={pagination.pageSize}
        onPageSizeChange={pagination.setPageSize}
        onPageChange={pagination.setCurrentPage}
      />

      {/* Audit Table */}
      <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
              <th className="py-3.5 px-4">Event ID</th>
              <th className="py-3.5 px-4">Event & Description</th>
              <th className="py-3.5 px-4">Actor</th>
              <th className="py-3.5 px-4">Module & Action</th>
              <th className="py-3.5 px-4">Entity</th>
              <th className="py-3.5 px-4">IP / Device / Browser</th>
              <th className="py-3.5 px-4">Location & Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--brand-primary)]/20 text-xs">
            {pagination.paginatedItems.map((l) => (
              <tr key={l.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap text-black dark:text-white">
                  {l.eventId}
                </td>
                <td className="py-3 px-4 max-w-md">
                  <p className="font-semibold text-black dark:text-white">
                    {l.eventName}
                  </p>
                  <p className="text-black dark:text-white mt-0.5 leading-relaxed">
                    {l.description}
                  </p>
                </td>
                <td className="py-3 px-4 font-medium whitespace-nowrap text-black dark:text-white">
                  {l.actorName}
                </td>
                <td className="py-3 px-4 whitespace-nowrap">
                  <div className="font-semibold" style={{color: 'var(--brand-primary)'}}>
                    {l.module}
                  </div>
                  <div className="text-xs font-medium text-black dark:text-white mt-0.5">
                    {formatActionLabel(l.action)}
                  </div>
                </td>
                <td className="py-3 px-4 font-medium text-black dark:text-white">
                  {l.impactedEntity}
                </td>
                <td className="py-3 px-4 text-black dark:text-white">
                  <div className="font-mono">{l.ipAddress}</div>
                  <div className="text-[11px] text-black dark:text-white">
                    {l.deviceInfo} · {l.browserInfo}
                  </div>
                </td>
                <td className="py-3 px-4 whitespace-nowrap text-black dark:text-white">
                  <div>{l.location}</div>
                  <div className="font-mono text-[11px] text-black dark:text-white">
                    {new Date(l.createdAt).toLocaleString()}
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-xs text-black dark:text-white">
                  No audit records match your filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Retention Policy Modal */}
      <Modal
        open={retentionModal}
        onClose={() => setRetentionModal(false)}
        title="Audit Log Retention Policy"
        subtitle="Purge audit log entries older than the specified retention window."
        size="sm"
      >
        <form onSubmit={handlePrune} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Retention Window (Days)
            </label>
            <input
              type="number"
              min="7"
              required
              value={retentionDays}
              onChange={(e) => setRetentionDays(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRetentionModal(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white"
            >
              {saving ? 'Applying...' : 'Apply Retention'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
