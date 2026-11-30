import React, {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {AlertTriangle, Bell, CheckCheck, ShoppingCart, SlidersHorizontal} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  ALERT_FILTER_OPTIONS,
  isAlertVisibleForHooks,
} from '../lib/alertAccess.ts';
import {api, getErrorMessage} from '../lib/api.ts';
import type {AlertNotification} from '../types/index.ts';
import {
  BranchFilterSelect,
  matchesAlertBranchScope,
  useBranchFilter,
} from '../components/ui/BranchFilterSelect.tsx';
import {Modal} from '../components/ui/Modal.tsx';
import {
  TablePaginationBar,
  useTablePagination,
} from '../components/ui/TablePagination.tsx';

export const AlertsPage: React.FC = () => {
  const {data, can, canSpecial, allowedBranches, user, refreshData} = useAuth();
  const {toast} = useToast();
  const {
    branchFilter,
    setBranchFilter,
    hasAllBranches,
    effectiveAllowedBranchIds,
  } = useBranchFilter();

  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [reorderAlert, setReorderAlert] = useState<AlertNotification | null>(null);
  const [supplierName, setSupplierName] = useState('Default Approved Supplier');
  const [reorderBranchId, setReorderBranchId] = useState('');
  const [reorderQty, setReorderQty] = useState('25');
  const [saving, setSaving] = useState(false);

  const alerts = data?.alerts || [];
  const products = data?.products || [];
  const branches = data?.branches || [];
  const users = data?.users || [];

  const visibleFilterOptions = useMemo(
    () =>
      ALERT_FILTER_OPTIONS.filter((opt) =>
        isAlertVisibleForHooks(opt.id, can, canSpecial)
      ),
    [can, canSpecial]
  );

  const filtered = useMemo(() => {
    return alerts.filter((a) => {
      if (!isAlertVisibleForHooks(a.type, can, canSpecial)) return false;
      if (
        !matchesAlertBranchScope({
          alert: a,
          branchFilter,
          hasAllBranches,
          effectiveAllowedBranchIds,
          branches,
          products,
          users,
        })
      ) {
        return false;
      }
      if (typeFilter !== 'ALL' && a.type !== typeFilter) return false;
      return true;
    });
  }, [
    alerts,
    typeFilter,
    can,
    canSpecial,
    branchFilter,
    hasAllBranches,
    effectiveAllowedBranchIds,
    branches,
    products,
    users,
  ]);

  const pagination = useTablePagination(filtered);

  const markRead = async (id: string) => {
    try {
      await api.patch(`/alerts/${id}/read`);
      await refreshData();
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await api.post('/alerts/read-all');
      toast('All Alerts Marked Read', 'Alert inbox cleared.', 'success');
      await refreshData();
    } catch (err) {
      toast('Error', getErrorMessage(err), 'error');
    }
  };

  const handleQuickReorder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reorderAlert?.productId) return;
    const prod = products.find((p) => p.id === reorderAlert.productId);
    if (!prod) return;
    const targetBranch =
      reorderBranchId || allowedBranches[0]?.id || user?.branchId || 'branch-bole';
    const targetBranchName =
      allowedBranches.find((b) => b.id === targetBranch)?.name ||
      allowedBranches[0]?.name ||
      'assigned branch';
    setSaving(true);
    try {
      await api.post('/purchases', {
        supplierName,
        branchId: targetBranch,
        status: 'PENDING_VERIFICATION',
        items: [
          {
            productId: prod.id,
            quantity: Number(reorderQty),
            unitCost: prod.costPrice,
            batchNumber: `REO-${Date.now().toString().slice(-5)}`,
          },
        ],
        notes: `Triggered from alert: ${reorderAlert.title}`,
      });
      await api.patch(`/alerts/${reorderAlert.id}/read`);
      toast(
        'Reorder Submitted for Verification',
        `Reorder purchase for ${reorderQty} ${prod.unit} of ${prod.name} (${targetBranchName}) submitted as Pending Verification in Inventory > Stock Receive Queue.`,
        'success'
      );
      setReorderAlert(null);
      await refreshData();
    } catch (err) {
      toast('Reorder Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{color: 'var(--brand-primary)'}}
          >
            Alerts & Automated Reorder Triggers
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            Real-time low stock, out-of-stock, near-expiry, variance loss, failed login, and password expiry notifications.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {can('settings', 'view') && (
            <Link
              to="/settings?tab=alerts"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-[var(--brand-primary)] bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
              style={{color: 'var(--brand-primary)'}}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Configure Alert Rules
            </Link>
          )}
          <button
            type="button"
            onClick={() => void markAllRead()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-[var(--brand-primary)] bg-white dark:bg-slate-900 text-black dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <CheckCheck className="w-4 h-4" />
            Mark All Read
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
        <select
          aria-label="Filter alert type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white font-medium min-w-[190px]"
        >
          <option value="ALL">All Alerts</option>
          {visibleFilterOptions.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>

        <BranchFilterSelect
          value={branchFilter}
          onChange={setBranchFilter}
          className="min-w-[200px]"
        />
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

      {filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {pagination.paginatedItems.map((a) => (
            <div
              key={a.id}
              className={`rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 ${
                a.isRead ? 'opacity-70' : ''
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle
                      className={`w-5 h-5 shrink-0 mt-0.5 ${
                        a.severity === 'CRITICAL'
                          ? 'text-red-600 dark:text-red-400'
                          : a.severity === 'WARNING'
                          ? 'text-amber-600 dark:text-amber-400'
                          : ''
                      }`}
                      style={
                        a.severity !== 'CRITICAL' && a.severity !== 'WARNING'
                          ? {color: 'var(--brand-primary)'}
                          : undefined
                      }
                    />
                    <h3
                      className="text-sm font-bold leading-snug"
                      style={{color: 'var(--brand-primary)'}}
                    >
                      {a.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {a.productId && can('purchases', 'create') && (
                      <button
                        type="button"
                        onClick={() => {
                          setReorderAlert(a);
                          setReorderBranchId(allowedBranches[0]?.id || user?.branchId || '');
                          setReorderQty('25');
                        }}
                        style={{backgroundColor: 'var(--brand-btn)'}}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-95 whitespace-nowrap"
                        title="Quick Reorder"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        Reorder
                      </button>
                    )}
                    {!a.isRead && (
                      <button
                        type="button"
                        onClick={() => void markRead(a.id)}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--brand-primary)] text-black dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                </div>

                <p className="mt-2 text-xs text-black dark:text-white leading-relaxed">
                  {a.message}
                </p>
              </div>

              <div className="pt-3 border-t border-[var(--brand-primary)]/30 flex items-center justify-between gap-2 text-xs text-black dark:text-white">
                <span className="font-mono text-[11px] truncate">
                  {a.type} · {new Date(a.createdAt).toLocaleString()}
                </span>
                <span
                  className={`font-semibold shrink-0 ${
                    a.isRead
                      ? 'text-black/60 dark:text-white/60'
                      : a.severity === 'CRITICAL'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {a.isRead ? 'Read' : 'Unread'}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 py-12 text-center">
          <Bell className="w-8 h-8 mx-auto mb-2" style={{color: 'var(--brand-primary)'}} />
          <p className="text-sm font-medium text-black dark:text-white">
            No active alerts in this category.
          </p>
        </div>
      )}

      {/* Quick Reorder Modal */}
      <Modal
        open={Boolean(reorderAlert)}
        onClose={() => setReorderAlert(null)}
        title="Automated Reorder Purchase"
        subtitle={reorderAlert?.title}
        size="sm"
      >
        <form onSubmit={handleQuickReorder} className="space-y-4">
          {allowedBranches.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Receiving Branch
              </label>
              <select
                value={reorderBranchId || allowedBranches[0]?.id || ''}
                onChange={(e) => setReorderBranchId(e.target.value)}
                disabled={allowedBranches.length <= 1}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white disabled:opacity-75"
              >
                {allowedBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Supplier Name
            </label>
            <input
              type="text"
              required
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Reorder Quantity
            </label>
            <input
              type="number"
              step="1"
              min="1"
              required
              value={reorderQty}
              onChange={(e) => setReorderQty(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <p className="text-[11px] text-black dark:text-white opacity-80">
            Submitted purchases enter Pending Verification in Inventory &gt; Stock Receive Queue before updating stock.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReorderAlert(null)}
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
              {saving ? 'Submitting...' : 'Submit Reorder Purchase'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
