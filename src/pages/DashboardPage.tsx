import React, {useMemo, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Package,
  Receipt,
  ShoppingCart,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useTheme} from '../context/ThemeContext.tsx';
import {
  AllocationVariancePieChart,
  HorizontalBreakdownChart,
  TrendBarChart,
} from '../components/charts/ThemeCharts.tsx';
import {
  BranchFilterSelect,
  formatBranchOptionLabel,
  hasProductInBranch,
  matchesAlertBranchScope,
  matchesAuditLogBranchScope,
  useBranchFilter,
} from '../components/ui/BranchFilterSelect.tsx';

type PeriodMode = 'daily' | 'weekly' | 'monthly' | 'custom';

export const DashboardPage: React.FC = () => {
  const {user, data, can} = useAuth();
  const {theme} = useTheme();
  const navigate = useNavigate();
  const systemColor = theme.primaryColor || '#0787F5';
  const {
    branchFilter,
    setBranchFilter,
    allowedBranches,
    hasAllBranches,
    effectiveAllowedBranchIds,
  } = useBranchFilter();

  const [period, setPeriod] = useState<PeriodMode>('daily');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date(Date.now() - 14 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );

  // When a role has all 5 Dashboard privileges (view, create, update, delete, export), show All Dashboards.
  // Otherwise, display the Role-Related Dashboard filtered by the user's module permissions & branches.
  const hasAllDashboards =
    can('dashboard', 'view') &&
    can('dashboard', 'create') &&
    can('dashboard', 'update') &&
    can('dashboard', 'delete') &&
    can('dashboard', 'export');

  const showProducts = hasAllDashboards || can('products', 'view') || can('inventory', 'view');
  const showInventory = hasAllDashboards || can('inventory', 'view');
  const showAlerts = hasAllDashboards || can('alerts', 'view') || can('inventory', 'view');
  const showSales = hasAllDashboards || can('sales', 'view');
  const showPurchases = hasAllDashboards || can('purchases', 'view');
  const showAudit = hasAllDashboards || can('auditLogs', 'view');
  const showAllocations = hasAllDashboards || can('requisitions', 'view') || can('sales', 'create');

  const products = data?.products || [];
  const allSales = data?.sales || [];
  const allPurchases = data?.purchases || [];
  const allMovements = data?.movements || [];
  const alerts = data?.alerts || [];
  const auditLogs = data?.auditLogs || [];
  const allAllocations = data?.allocations || [];
  const currency = data?.config?.company?.currency || 'ETB';

  const matchesBranch = (itemBranchId?: string) => {
    if (!itemBranchId) return branchFilter === 'ALL';
    if (branchFilter !== 'ALL') return itemBranchId === branchFilter;
    if (hasAllBranches) return true;
    return allowedBranches.some((b) => b.id === itemBranchId);
  };

  const sales = useMemo(
    () => allSales.filter((s) => matchesBranch(s.branchId)),
    [allSales, branchFilter, hasAllBranches, allowedBranches]
  );

  const purchases = useMemo(
    () => allPurchases.filter((p) => matchesBranch(p.branchId)),
    [allPurchases, branchFilter, hasAllBranches, allowedBranches]
  );

  const movements = useMemo(
    () => allMovements.filter((m) => matchesBranch(m.branchId)),
    [allMovements, branchFilter, hasAllBranches, allowedBranches]
  );

  const scopedAllocations = useMemo(
    () =>
      allAllocations.filter((a) => {
        if (!matchesBranch(a.branchId)) return false;
        const prod = products.find((p) => p.id === a.productId && !p.deletedAt);
        return Boolean(prod && hasProductInBranch(prod, a.branchId));
      }),
    [allAllocations, products, branchFilter, hasAllBranches, allowedBranches]
  );

  const varianceSummary = useMemo(() => {
    let lossCount = 0;
    let lossAmount = 0;
    let moreCount = 0;
    let moreAmount = 0;
    let normalSettledCount = 0;
    let normalAllCount = 0;
    let activeCount = 0;
    for (const a of scopedAllocations) {
      if (a.status === 'REVERSED') continue;
      if (a.status === 'ACTIVE') activeCount++;
      if (a.varianceStatus === 'LOSS') {
        lossCount++;
        lossAmount += a.varianceAmount || 0;
      } else if (a.varianceStatus === 'MORE') {
        moreCount++;
        moreAmount += a.varianceAmount || 0;
      } else {
        normalAllCount++;
        if (a.status === 'CLOSED') {
          normalSettledCount++;
        }
      }
    }
    return {
      totalCount: lossCount + normalAllCount + moreCount,
      lossCount,
      lossAmount: Number(lossAmount.toFixed(2)),
      moreCount,
      moreAmount: Number(moreAmount.toFixed(2)),
      normalCount: normalSettledCount,
      normalAllCount,
      activeCount,
    };
  }, [scopedAllocations]);

  const branchScopedQty = (p: (typeof products)[number]) => {
    if (branchFilter !== 'ALL') {
      return p.branchStocks?.[branchFilter] ?? 0;
    }
    if (hasAllBranches) return p.currentQty;
    return allowedBranches.reduce(
      (sum, b) => sum + (p.branchStocks?.[b.id] ?? 0),
      0
    );
  };

  const scopedProducts = useMemo(
    () =>
      products.filter((p) =>
        branchFilter !== 'ALL'
          ? hasProductInBranch(p, branchFilter)
          : hasAllBranches || allowedBranches.some((b) => hasProductInBranch(p, b.id))
      ),
    [products, branchFilter, hasAllBranches, allowedBranches]
  );

  const scopedAlerts = useMemo(
    () =>
      alerts.filter((a) =>
        matchesAlertBranchScope({
          alert: a,
          branchFilter,
          hasAllBranches,
          effectiveAllowedBranchIds,
          branches: data?.branches || [],
          products,
          users: data?.users || [],
        })
      ),
    [alerts, branchFilter, hasAllBranches, effectiveAllowedBranchIds, data?.branches, products, data?.users]
  );

  const scopedAuditLogs = useMemo(() => {
    const userById = new Map((data?.users || []).map((u) => [u.id, u]));
    return auditLogs.filter((log) =>
      matchesAuditLogBranchScope({
        log,
        branchFilter,
        hasAllBranches,
        effectiveAllowedBranchIds,
        branches: data?.branches || [],
        userById,
      })
    );
  }, [auditLogs, branchFilter, hasAllBranches, effectiveAllowedBranchIds, data?.branches, data?.users]);

  const receiptCounters = useMemo(() => {
    return {
      pending: purchases.filter((p) => (p.status || 'RECEIVED') === 'PENDING_VERIFICATION').length,
      verified: purchases.filter((p) => p.status === 'VERIFIED').length,
      received: purchases.filter((p) => (p.status || 'RECEIVED') === 'RECEIVED').length,
      rejected: purchases.filter((p) => p.status === 'REJECTED').length,
    };
  }, [purchases]);

  const metrics = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const monthStr = todayStr.slice(0, 7);

    const totalProducts = scopedProducts.length;
    const totalStockUnits = scopedProducts.reduce(
      (s, p) => s + branchScopedQty(p),
      0
    );
    const totalValuation = scopedProducts.reduce(
      (s, p) => s + branchScopedQty(p) * p.costPrice,
      0
    );
    const lowStockItems = scopedProducts.filter(
      (p) => branchScopedQty(p) <= p.reorderLevel
    ).length;

    const todaySales = sales
      .filter((s) => s.createdAt.slice(0, 10) === todayStr)
      .reduce((sum, s) => sum + s.totalAmount, 0);
    const monthlySales = sales
      .filter((s) => s.createdAt.slice(0, 7) === monthStr)
      .reduce((sum, s) => sum + s.totalAmount, 0);
    const receivedPurchases = purchases.filter(
      (p) => (p.status || 'RECEIVED') === 'RECEIVED'
    );
    const totalPurchases = receivedPurchases.reduce((sum, p) => sum + p.totalAmount, 0);

    return {
      totalProducts,
      totalStockUnits,
      totalValuation,
      lowStockItems,
      todaySales,
      monthlySales,
      totalPurchases,
      receivedPurchaseCount: receivedPurchases.length,
    };
  }, [scopedProducts, sales, purchases, branchFilter, hasAllBranches, allowedBranches]);

  // Sales & Purchases Trend Chart Data
  const salesChartData = useMemo(() => {
    const now = new Date();
    const receivedPurchases = purchases.filter(
      (p) => (p.status || 'RECEIVED') === 'RECEIVED'
    );

    if (period === 'daily') {
      const days: Array<{label: string; key: string}> = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getTime() - i * 86400000);
        days.push({
          key: d.toISOString().slice(0, 10),
          label: d.toLocaleDateString('en-US', {weekday: 'short'}),
        });
      }
      return days.map((d) => ({
        label: d.label,
        primary: showSales
          ? Math.round(
              sales
                .filter((s) => s.createdAt.slice(0, 10) === d.key)
                .reduce((sum, s) => sum + s.totalAmount, 0)
            )
          : 0,
        secondary: showPurchases
          ? Math.round(
              receivedPurchases
                .filter((p) => p.createdAt.slice(0, 10) === d.key)
                .reduce((sum, p) => sum + p.totalAmount, 0)
            )
          : 0,
      }));
    }

    if (period === 'weekly') {
      return [3, 2, 1, 0].map((wIdx) => {
        const end = now.getTime() - wIdx * 7 * 86400000;
        const start = end - 7 * 86400000;
        const inRange = (iso: string) => {
          const t = new Date(iso).getTime();
          return t >= start && t <= end;
        };
        return {
          label: wIdx === 0 ? 'This Wk' : `Wk -${wIdx}`,
          primary: showSales
            ? Math.round(
                sales.filter((s) => inRange(s.createdAt)).reduce((a, b) => a + b.totalAmount, 0)
              )
            : 0,
          secondary: showPurchases
            ? Math.round(
                receivedPurchases
                  .filter((p) => inRange(p.createdAt))
                  .reduce((a, b) => a + b.totalAmount, 0)
              )
            : 0,
        };
      });
    }

    if (period === 'monthly') {
      const months: Array<{key: string; label: string}> = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        months.push({
          key: d.toISOString().slice(0, 7),
          label: d.toLocaleDateString('en-US', {month: 'short'}),
        });
      }
      return months.map((m) => ({
        label: m.label,
        primary: showSales
          ? Math.round(
              sales
                .filter((s) => s.createdAt.slice(0, 7) === m.key)
                .reduce((sum, s) => sum + s.totalAmount, 0)
            )
          : 0,
        secondary: showPurchases
          ? Math.round(
              receivedPurchases
                .filter((p) => p.createdAt.slice(0, 7) === m.key)
                .reduce((sum, p) => sum + p.totalAmount, 0)
            )
          : 0,
      }));
    }

    const startMs = new Date(customStart).getTime();
    const endMs = new Date(customEnd).getTime() + 86400000;
    const grouped = new Map<string, {sales: number; pur: number}>();
    if (showSales) {
      for (const s of sales) {
        const t = new Date(s.createdAt).getTime();
        if (t >= startMs && t <= endMs) {
          const k = s.createdAt.slice(5, 10);
          const cur = grouped.get(k) || {sales: 0, pur: 0};
          cur.sales += s.totalAmount;
          grouped.set(k, cur);
        }
      }
    }
    if (showPurchases) {
      for (const p of receivedPurchases) {
        const t = new Date(p.createdAt).getTime();
        if (t >= startMs && t <= endMs) {
          const k = p.createdAt.slice(5, 10);
          const cur = grouped.get(k) || {sales: 0, pur: 0};
          cur.pur += p.totalAmount;
          grouped.set(k, cur);
        }
      }
    }
    return Array.from(grouped.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, v]) => ({
        label,
        primary: Math.round(v.sales),
        secondary: Math.round(v.pur),
      }));
  }, [period, sales, purchases, customStart, customEnd, showSales, showPurchases]);

  // Stock Movement Trends (Stock In vs Stock Out)
  const movementChartData = useMemo(() => {
    const now = new Date();
    const days: Array<{label: string; key: string}> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      days.push({
        key: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('en-US', {weekday: 'short'}),
      });
    }
    return days.map((d) => {
      const dayMovs = movements.filter((m) => m.createdAt.slice(0, 10) === d.key);
      const stockIn = dayMovs
        .filter((m) => m.quantity > 0)
        .reduce((s, m) => s + m.quantity, 0);
      const stockOut = dayMovs
        .filter((m) => m.quantity < 0)
        .reduce((s, m) => s + Math.abs(m.quantity), 0);
      return {
        label: d.label,
        primary: Number(stockIn.toFixed(1)),
        secondary: Number(stockOut.toFixed(1)),
      };
    });
  }, [movements]);

  // Top Selling Products
  const topSelling = useMemo(() => {
    const map = new Map<string, {qty: number; rev: number}>();
    for (const s of sales) {
      for (const item of s.items) {
        const cur = map.get(item.productId) || {qty: 0, rev: 0};
        cur.qty += item.quantity;
        cur.rev += item.quantity * item.unitPrice;
        map.set(item.productId, cur);
      }
    }
    return Array.from(map.entries())
      .map(([productId, stats]) => {
        const prod = products.find((p) => p.id === productId);
        return {
          label: prod?.name || productId,
          value: Math.round(stats.rev),
          meta: `${stats.qty} ${prod?.unit || 'units'}`,
        };
      })
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);
  }, [sales, products]);

  const lowStockList = useMemo(
    () =>
      scopedProducts
        .filter((p) => branchScopedQty(p) <= p.reorderLevel)
        .slice(0, 5),
    [scopedProducts, branchFilter, hasAllBranches, allowedBranches]
  );

  const selectedBranchObj = allowedBranches.find((b) => b.id === branchFilter);
  const branchScopeLabel =
    branchFilter !== 'ALL' && selectedBranchObj
      ? formatBranchOptionLabel(selectedBranchObj)
      : hasAllBranches
      ? 'All Branches'
      : allowedBranches.map((b) => b.name).join(', ') || user?.branchName || 'Assigned Branch';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1
              className="text-2xl font-bold tracking-tight"
              style={{color: 'var(--brand-primary)'}}
            >
              {hasAllDashboards
                ? 'Executive Inventory & Operations Overview'
                : `${user?.roleName || 'Role'} Workspace Dashboard`}
            </h1>
            <span
              className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border border-[var(--brand-primary)]"
              style={{color: 'var(--brand-primary)'}}
            >
              {hasAllDashboards ? 'All Dashboards' : 'Role-Related View'} · {branchScopeLabel}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            {hasAllDashboards
              ? 'Full organization telemetry: stock valuation, recipe consumption, branch activity, and financials.'
              : `Focused metrics for your ${user?.roleName || 'assigned'} responsibilities across ${branchScopeLabel}.`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <BranchFilterSelect
            value={branchFilter}
            onChange={setBranchFilter}
            ariaLabel="Filter dashboard by branch"
          />
        </div>
      </div>

      {/* Role-Gated KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {showProducts && (
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-black dark:text-white">
              <span>Total Products</span>
              <Package className="w-4 h-4" style={{color: 'var(--brand-primary)'}} />
            </div>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {metrics.totalProducts}
            </p>
            <p className="mt-1 text-[11px] text-black dark:text-white truncate">
              Active SKUs ({branchScopeLabel})
            </p>
          </div>
        )}

        {showInventory && (
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-black dark:text-white">
              <span>Available Stock</span>
              <Boxes className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {Math.round(metrics.totalStockUnits).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-black dark:text-white font-mono tabular-nums">
              Value: {Math.round(metrics.totalValuation).toLocaleString()} {currency}
            </p>
          </div>
        )}

        {showAlerts && (
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-black dark:text-white">
              <span>Low Stock Items</span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {metrics.lowStockItems}
            </p>
            <p className="mt-1 text-[11px] text-black dark:text-white">
              {scopedAlerts.filter((a) => !a.isRead).length} unread system alerts
            </p>
          </div>
        )}

        {showSales && (
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-black dark:text-white">
              <span>Today's Sales</span>
              <TrendingUp className="w-4 h-4" style={{color: 'var(--brand-primary)'}} />
            </div>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {Math.round(metrics.todaySales).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-black dark:text-white">
              {currency} gross today
            </p>
          </div>
        )}

        {showSales && (
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-black dark:text-white">
              <span>Monthly Sales</span>
              <Receipt className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {Math.round(metrics.monthlySales).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-black dark:text-white">
              {currency} current month
            </p>
          </div>
        )}

        {showPurchases && (
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-black dark:text-white">
              <span>Received Purchases</span>
              <ShoppingCart className="w-4 h-4" style={{color: 'var(--brand-primary)'}} />
            </div>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {Math.round(metrics.totalPurchases).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-black dark:text-white">
              {metrics.receivedPurchaseCount} confirmed GRNs ({currency})
            </p>
          </div>
        )}
      </div>

      {/* Purchase Verification & Stock Receiving Workflow Counters */}
      {(showPurchases || showInventory) && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-black dark:text-white">Pending Receipts</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {receiptCounters.pending}
              </p>
              <p className="text-[11px] text-black dark:text-white">Awaiting Inventory Verification</p>
            </div>
            <Clock className="w-5 h-5 text-amber-500 shrink-0" />
          </div>
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-black dark:text-white">Verified Receipts</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0787F5]">
                {receiptCounters.verified}
              </p>
              <p className="text-[11px] text-black dark:text-white">Ready to Post to Stock</p>
            </div>
            <ClipboardCheck className="w-5 h-5 text-[#0787F5] shrink-0" />
          </div>
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-black dark:text-white">Received Stock</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {receiptCounters.received}
              </p>
              <p className="text-[11px] text-black dark:text-white">Confirmed in Branch Inventory</p>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          </div>
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-black dark:text-white">Rejected Receipts</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
                {receiptCounters.rejected}
              </p>
              <p className="text-[11px] text-black dark:text-white">Returned to Purchasing</p>
            </div>
            <XCircle className="w-5 h-5 text-red-500 shrink-0" />
          </div>
        </div>
      )}

      {/* Role-Gated Charts Row */}
      {(showSales || showPurchases || showInventory) && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {(showSales || showPurchases) && (
            <TrendBarChart
              title={
                showSales && showPurchases
                  ? 'Sales vs Confirmed Purchase Performance'
                  : showSales
                  ? 'Sales Performance'
                  : 'Confirmed Purchase Throughput'
              }
              subtitle={`Role-scoped financial throughput (${branchScopeLabel})`}
              data={salesChartData}
              primaryLabel={showSales ? 'Sales' : '—'}
              secondaryLabel={showPurchases ? 'Purchases' : '—'}
              unitPrefix={`${currency} `}
              rightSlot={
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg border border-[var(--brand-primary)] bg-white dark:bg-slate-900">
                  {(['daily', 'weekly', 'monthly', 'custom'] as PeriodMode[]).map(
                    (mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setPeriod(mode)}
                        style={
                          period === mode
                            ? {backgroundColor: 'var(--brand-primary)', color: '#ffffff'}
                            : undefined
                        }
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md capitalize ${
                          period === mode
                            ? 'shadow-xs'
                            : 'text-black dark:text-white'
                        }`}
                      >
                        {mode}
                      </button>
                    )
                  )}
                </div>
              }
            />
          )}

          {showInventory && (
            <TrendBarChart
              title="Inventory & Stock Movement Trends"
              subtitle={`7-day unit inflows vs recipe/sales consumption (${branchScopeLabel})`}
              data={movementChartData}
              primaryLabel="Stock In"
              secondaryLabel="Stock Out"
            />
          )}
        </div>
      )}

      {period === 'custom' && (showSales || showPurchases) && (
        <div className="rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-4">
          <span className="text-xs font-semibold text-black dark:text-white">
            Custom Chart Date Range:
          </span>
          <input
            type="date"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
          />
          <span className="text-xs text-black dark:text-white">to</span>
          <input
            type="date"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
          />
        </div>
      )}

      {/* Allocation Variance & Balances Pie Chart Only (Scalable for Many Allocations) — Before Top Selling Products */}
      {showAllocations && (
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3
                className="text-sm font-semibold"
                style={{color: 'var(--brand-primary)'}}
              >
                Allocation Variance &amp; Balances
              </h3>
              <p className="text-xs text-black dark:text-white mt-0.5">
                Salesperson &amp; material variance overview ({varianceSummary.totalCount} tracked in {branchScopeLabel}) · Click any slice or legend row for full paginated records
              </p>
            </div>
            <div className="flex items-center gap-3">
              {can('reports', 'view') && (
                <Link
                  to="/reports?tab=variance"
                  className="text-xs font-medium inline-flex items-center gap-0.5 hover:underline"
                  style={{color: 'var(--brand-primary)'}}
                >
                  Variance Report <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              )}
              <Link
                to="/raw-materials?tab=usage"
                className="text-xs font-medium inline-flex items-center gap-0.5 hover:underline"
                style={{color: 'var(--brand-primary)'}}
              >
                Raw Materials <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
            <div className="rounded-xl border border-red-300 bg-red-50/70 dark:border-red-800 dark:bg-red-950/30 p-3 flex items-center justify-between">
              <div>
                <span className="font-bold text-red-700 dark:text-red-300">
                  LOSS: {varianceSummary.lossCount}
                </span>
                <div className="text-red-700 dark:text-red-300 mt-0.5">
                  -{varianceSummary.lossAmount.toLocaleString()} {currency}
                </div>
              </div>
              <span className="w-3 h-3 rounded-xs bg-[#EF4444] shrink-0" />
            </div>
            <div className="rounded-xl border border-[var(--brand-primary)]/40 bg-[var(--brand-primary)]/5 p-3 flex items-center justify-between">
              <div>
                <span className="font-bold" style={{color: 'var(--brand-primary)'}}>
                  NORMAL: {varianceSummary.normalAllCount}
                </span>
                <div className="text-black dark:text-white mt-0.5">
                  Settled: {varianceSummary.normalCount} · Active: {varianceSummary.activeCount}
                </div>
              </div>
              <span
                className="w-3 h-3 rounded-xs shrink-0"
                style={{backgroundColor: systemColor}}
              />
            </div>
            <div className="rounded-xl border border-[#159E37]/40 bg-[#159E37]/10 p-3 flex items-center justify-between">
              <div>
                <span className="font-bold text-[#159E37] dark:text-emerald-400">
                  MORE: {varianceSummary.moreCount}
                </span>
                <div className="text-[#159E37] dark:text-emerald-400 mt-0.5">
                  +{varianceSummary.moreAmount.toLocaleString()} {currency}
                </div>
              </div>
              <span className="w-3 h-3 rounded-xs bg-[#159E37] shrink-0" />
            </div>
          </div>

          <AllocationVariancePieChart
            activeKey="ALL"
            onSelectSlice={(key) => {
              if (can('reports', 'view')) {
                navigate(`/reports?tab=variance&status=${key}`);
              } else {
                navigate('/raw-materials?tab=usage');
              }
            }}
            slices={[
              {
                key: 'LOSS',
                label: 'Loss',
                value: varianceSummary.lossCount,
                color: '#EF4444',
                detailText: `-${varianceSummary.lossAmount.toLocaleString()} ${currency}`,
              },
              {
                key: 'NORMAL',
                label: 'Normal',
                value: varianceSummary.normalAllCount,
                color: systemColor,
                detailText: `${varianceSummary.normalCount} settled · ${varianceSummary.activeCount} active`,
              },
              {
                key: 'MORE',
                label: 'More',
                value: varianceSummary.moreCount,
                color: '#159E37',
                detailText: `+${varianceSummary.moreAmount.toLocaleString()} ${currency}`,
              },
            ]}
          />
        </div>
      )}

      {/* Role-Gated Bottom Analytical Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {showSales && (
          <HorizontalBreakdownChart
            title="Top Selling Products"
            subtitle={`Revenue share (${currency} · ${branchScopeLabel})`}
            items={topSelling}
            valueSuffix={` ${currency}`}
          />
        )}

        {/* Low Stock & Reorder Watchlist */}
        {showInventory && (
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3
                  className="text-sm font-semibold"
                  style={{color: 'var(--brand-primary)'}}
                >
                  Low Stock Reorder Triggers
                </h3>
                <p className="text-xs text-black dark:text-white mt-0.5">
                  Items at or below safety threshold ({branchScopeLabel})
                </p>
              </div>
              <Link
                to="/inventory"
                className="text-xs font-medium inline-flex items-center gap-0.5 hover:underline"
                style={{color: 'var(--brand-primary)'}}
              >
                Manage <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            {lowStockList.length === 0 ? (
              <div className="py-8 text-center text-xs text-black dark:text-white">
                All products are above reorder levels.
              </div>
            ) : (
              <div className="divide-y divide-[var(--brand-primary)]/20">
                {lowStockList.map((p) => {
                  const qty = branchScopedQty(p);
                  return (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-black dark:text-white truncate">
                          {p.name}
                        </p>
                        <p className="text-[11px] text-black dark:text-white font-mono">
                          {p.sku} · Reorder at {p.reorderLevel} {p.unit}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-mono font-semibold tabular-nums shrink-0 ${
                          qty <= 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {qty} {p.unit}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Recent Activities */}
        {showAudit && (
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3
                  className="text-sm font-semibold"
                  style={{color: 'var(--brand-primary)'}}
                >
                  Recent Activities
                </h3>
                <p className="text-xs text-black dark:text-white mt-0.5">
                  Latest system & stock audit events
                </p>
              </div>
              <Link
                to="/audit-logs"
                className="text-xs font-medium inline-flex items-center gap-0.5 hover:underline"
                style={{color: 'var(--brand-primary)'}}
              >
                Audit Log <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="divide-y divide-[var(--brand-primary)]/20">
              {scopedAuditLogs.length === 0 ? (
                <div className="py-8 text-center text-xs text-black dark:text-white">
                  No recent activities in selected branch scope.
                </div>
              ) : (
                scopedAuditLogs.slice(0, 5).map((log) => (
                  <div key={log.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-black dark:text-white truncate">
                        {log.eventName}
                      </span>
                      <span className="text-[11px] text-black dark:text-white font-mono shrink-0">
                        {new Date(log.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-[11px] text-black dark:text-white mt-0.5 line-clamp-1">
                      {log.description}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
