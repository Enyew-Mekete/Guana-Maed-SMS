import React, {useMemo, useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {
  Boxes,
  CheckCircle2,
  ClipboardList,
  Edit2,
  Eye,
  Flag,
  PackageCheck,
  Plus,
  RotateCcw,
  Search,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, getErrorMessage} from '../lib/api.ts';
import type {SalesAllocation, StockRequisition} from '../types/index.ts';
import {
  BranchFilterSelect,
  hasProductInBranch,
  useBranchFilter,
} from '../components/ui/BranchFilterSelect.tsx';
import {ExportToolbar} from '../components/ui/ExportToolbar.tsx';
import {Modal} from '../components/ui/Modal.tsx';
import {
  TablePaginationBar,
  useTablePagination,
} from '../components/ui/TablePagination.tsx';

type PageTab = 'available' | 'usage' | 'requests';
type AllocFilter = 'ALL' | 'ACTIVE' | 'CLOSED' | 'REVERSED' | 'LOSS' | 'MORE' | 'NORMAL';
type ReqFilter = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVERSED';

export const StockRequestsPage: React.FC = () => {
  const {user, data, can, canSpecial, allowedBranches, hasAllBranches, refreshData} = useAuth();
  const {toast, confirm} = useToast();
  const {branchFilter, setBranchFilter, effectiveAllowedBranchIds} = useBranchFilter();
  const [searchParams, setSearchParams] = useSearchParams();

  const resolveTabFromParam = (raw: string | null): PageTab => {
    if (raw === 'usage' || raw === 'allocations') return 'usage';
    if (raw === 'requests') return 'requests';
    return 'available';
  };
  const tab = resolveTabFromParam(searchParams.get('tab'));
  const setTab = (next: PageTab) => {
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set('tab', next);
        return p;
      },
      {replace: true}
    );
  };

  const [search, setSearch] = useState('');
  const [usageScope, setUsageScope] = useState<'ALL' | 'MINE'>('ALL');
  const [allocFilter, setAllocFilter] = useState<AllocFilter>('ALL');
  const [reqFilter, setReqFilter] = useState<ReqFilter>('ALL');
  const [saving, setSaving] = useState(false);

  // Request Raw Material Modal
  const [requestOpen, setRequestOpen] = useState(false);
  const [reqProductId, setReqProductId] = useState('');
  const [reqBranchId, setReqBranchId] = useState('');
  const [reqQty, setReqQty] = useState('1');
  const [reqNotes, setReqNotes] = useState('');

  // Stock Controller Review Modal
  const [reviewingReq, setReviewingReq] = useState<StockRequisition | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [reviewQty, setReviewQty] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');

  // Close / Finish Allocation Modal
  const [closingAlloc, setClosingAlloc] = useState<SalesAllocation | null>(null);
  const [actualRemainingInput, setActualRemainingInput] = useState('0');
  const [closeNotes, setCloseNotes] = useState('');

  // Details Modal
  const [viewingAlloc, setViewingAlloc] = useState<SalesAllocation | null>(null);

  // Reverse Approved Request Modal (Super Admin / Privileged)
  const [reversingReq, setReversingReq] = useState<StockRequisition | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  // Edit Approved Request Modal (Super Admin / Privileged)
  const [editingApprovedReq, setEditingApprovedReq] = useState<StockRequisition | null>(null);
  const [editApprovedProductId, setEditApprovedProductId] = useState('');
  const [editApprovedBranchId, setEditApprovedBranchId] = useState('');
  const [editApprovedQty, setEditApprovedQty] = useState('');
  const [editApprovedNotes, setEditApprovedNotes] = useState('');

  const products = data?.products || [];
  const categories = data?.categories || [];
  const branches = data?.branches || [];
  const requisitions = data?.requisitions || [];
  const allocations = data?.allocations || [];
  const currency = data?.config?.company?.currency || 'ETB';

  const getCategoryName = (categoryId?: string) =>
    categories.find((c) => c.id === categoryId)?.name || 'Uncategorized';

  const canApprove = can('requisitions', 'update');
  const canManageApproved =
    user?.roleId === 'role-super-admin' ||
    (user?.roleName || '').trim().toLowerCase() === 'super admin' ||
    canSpecial('manageApprovedRequisitions');
  const canViewAll =
    canSpecial('viewAllStockAllocations') ||
    can('requisitions', 'update') ||
    can('inventory', 'update') ||
    can('reports', 'view');

  const rawMaterials = useMemo(() => {
    const raw = products.filter((p) => !p.isFinishedGood);
    return raw.length > 0 ? raw : products;
  }, [products]);

  const modalRawMaterials = useMemo(
    () => rawMaterials.filter((p) => !reqBranchId || hasProductInBranch(p, reqBranchId)),
    [rawMaterials, reqBranchId]
  );

  const openRequestModal = () => {
    const defaultBr =
      (branchFilter !== 'ALL' ? branchFilter : '') ||
      allowedBranches.find((b) => b.id === user?.branchId)?.id ||
      allowedBranches[0]?.id ||
      user?.branchId ||
      '';
    setReqBranchId(defaultBr);
    const branchRaws = rawMaterials.filter(
      (p) => !defaultBr || hasProductInBranch(p, defaultBr)
    );
    const defaultRaw =
      branchRaws.find((p) => p.id === 'prod-sugar') || branchRaws[0];
    setReqProductId(defaultRaw?.id || '');
    setReqQty('1');
    setReqNotes('');
    setRequestOpen(true);
  };

  const openReviewModal = (req: StockRequisition, decision: 'APPROVED' | 'REJECTED') => {
    setReviewingReq(req);
    setReviewDecision(decision);
    setReviewQty(String(req.requestedQty));
    setReviewNotes('');
  };

  const openCloseModal = (alloc: SalesAllocation) => {
    setClosingAlloc(alloc);
    setActualRemainingInput('0');
    setCloseNotes('');
  };

  const openReverseModal = (req: StockRequisition) => {
    setReversingReq(req);
    setReverseReason('');
  };

  const openEditApprovedModal = (req: StockRequisition) => {
    setEditingApprovedReq(req);
    setEditApprovedProductId(req.productId);
    setEditApprovedBranchId(req.branchId);
    setEditApprovedQty(String(req.approvedQty ?? req.requestedQty));
    setEditApprovedNotes(req.reviewNotes || '');
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/requisitions', {
        productId: reqProductId,
        branchId: reqBranchId,
        requestedQty: Number(reqQty),
        notes: reqNotes,
      });
      toast(
        'Request Submitted',
        'Your raw material requisition was sent to the Inventory Officer for approval.',
        'success'
      );
      setRequestOpen(false);
      setTab('requests');
      await refreshData();
    } catch (err) {
      toast('Request Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingReq) return;
    setSaving(true);
    try {
      await api.put(`/requisitions/${reviewingReq.id}/review`, {
        decision: reviewDecision,
        approvedQty: reviewDecision === 'APPROVED' ? Number(reviewQty) : undefined,
        reviewNotes,
      });
      toast(
        reviewDecision === 'APPROVED' ? 'Approved & Issued' : 'Request Rejected',
        reviewDecision === 'APPROVED'
          ? `${reviewQty} ${reviewingReq.unit} deducted from branch stock and added to ${reviewingReq.requestedByName}.`
          : `Request ${reviewingReq.requestCode} rejected.`,
        reviewDecision === 'APPROVED' ? 'success' : 'info'
      );
      setReviewingReq(null);
      await refreshData();
    } catch (err) {
      toast('Review Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelRequest = async (req: StockRequisition) => {
    const ok = await confirm({
      title: 'Cancel Requisition',
      message: `Cancel pending request ${req.requestCode} for ${req.requestedQty} ${req.unit}?`,
      confirmLabel: 'Cancel Request',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/requisitions/${req.id}`);
      toast('Request Cancelled', `${req.requestCode} removed.`, 'success');
      await refreshData();
    } catch (err) {
      toast('Cancel Failed', getErrorMessage(err), 'error');
    }
  };

  const handleCloseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closingAlloc) return;
    setSaving(true);
    try {
      const res = await api.post<SalesAllocation>(`/allocations/${closingAlloc.id}/close`, {
        actualRemainingQty: Number(actualRemainingInput || 0),
        notes: closeNotes,
      });
      const updated = res.data;
      toast(
        `Batch Closed (${updated.varianceStatus})`,
        updated.varianceStatus === 'LOSS'
          ? `Loss recorded: ${updated.varianceQty} ${updated.unit} (${updated.varianceAmount.toLocaleString()} ${currency}).`
          : updated.varianceStatus === 'MORE'
          ? `Excess sales profit recorded: +${updated.varianceQty} ${updated.unit} (+${updated.varianceAmount.toLocaleString()} ${currency}).`
          : 'Usage matched allocated stock cleanly (Normal).',
        updated.varianceStatus === 'LOSS' ? 'warning' : 'success'
      );
      setClosingAlloc(null);
      await refreshData();
    } catch (err) {
      toast('Close Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReverseApprovedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversingReq) return;
    setSaving(true);
    try {
      const res = await api.post<{returnedToStockQty: number}>(
        `/requisitions/${reversingReq.id}/reverse`,
        {reason: reverseReason}
      );
      toast(
        'Approved Request Reversed',
        `Reversed ${reversingReq.requestCode} and returned ${res.data.returnedToStockQty} ${reversingReq.unit} back to branch stock.`,
        'success'
      );
      setReversingReq(null);
      await refreshData();
    } catch (err) {
      toast('Reverse Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEditApprovedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingApprovedReq) return;
    setSaving(true);
    try {
      await api.put(`/requisitions/${editingApprovedReq.id}/approved-edit`, {
        productId: editApprovedProductId,
        branchId: editApprovedBranchId,
        approvedQty: Number(editApprovedQty),
        reviewNotes: editApprovedNotes,
      });
      toast(
        'Approved Request Updated',
        `Updated ${editingApprovedReq.requestCode} and reconciled branch & salesperson stock balances.`,
        'success'
      );
      setEditingApprovedReq(null);
      await refreshData();
    } catch (err) {
      toast('Update Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const matchesBranch = (bId: string) => {
    if (branchFilter !== 'ALL') return bId === branchFilter;
    return hasAllBranches || effectiveAllowedBranchIds.has(bId);
  };

  const branchScopedRequisitions = useMemo(
    () => requisitions.filter((r) => matchesBranch(r.branchId)),
    [requisitions, branchFilter, hasAllBranches, effectiveAllowedBranchIds]
  );

  const branchScopedAllocations = useMemo(
    () =>
      allocations.filter((a) => {
        if (!matchesBranch(a.branchId)) return false;
        const prod = products.find((p) => p.id === a.productId && !p.deletedAt);
        return Boolean(prod && hasProductInBranch(prod, a.branchId));
      }),
    [allocations, products, branchFilter, hasAllBranches, effectiveAllowedBranchIds]
  );

  const pendingCount = useMemo(
    () => branchScopedRequisitions.filter((r) => r.status === 'PENDING').length,
    [branchScopedRequisitions]
  );

  const summary = useMemo(() => {
    let activeCount = 0;
    let totalAllocated = 0;
    let totalUsed = 0;
    let totalRemaining = 0;
    let lossCount = 0;
    let lossAmount = 0;
    let moreCount = 0;
    let moreAmount = 0;

    for (const a of branchScopedAllocations) {
      if (a.status === 'ACTIVE') activeCount++;
      totalAllocated += a.allocatedQty;
      totalUsed += a.usedQty;
      totalRemaining += a.remainingQty;
      if (a.varianceStatus === 'LOSS') {
        lossCount++;
        lossAmount += a.varianceAmount;
      } else if (a.varianceStatus === 'MORE') {
        moreCount++;
        moreAmount += a.varianceAmount;
      }
    }

    return {
      activeCount,
      totalAllocated: Number(totalAllocated.toFixed(3)),
      totalUsed: Number(totalUsed.toFixed(3)),
      totalRemaining: Number(totalRemaining.toFixed(3)),
      lossCount,
      lossAmount: Number(lossAmount.toFixed(2)),
      moreCount,
      moreAmount: Number(moreAmount.toFixed(2)),
    };
  }, [branchScopedAllocations]);

  const availableAllocations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return branchScopedAllocations.filter((a) => {
      if (a.status !== 'ACTIVE') return false;
      if (!q) return true;
      const prod = products.find((p) => p.id === a.productId);
      const cat = getCategoryName(prod?.categoryId);
      return (
        a.allocationCode.toLowerCase().includes(q) ||
        a.productId.toLowerCase().includes(q) ||
        a.salesPersonName.toLowerCase().includes(q) ||
        (prod?.name || '').toLowerCase().includes(q) ||
        (prod?.sku || '').toLowerCase().includes(q) ||
        (prod?.barcode || '').toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q)
      );
    });
  }, [branchScopedAllocations, search, products, categories]);

  const filteredAllocations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return branchScopedAllocations.filter((a) => {
      if (usageScope === 'MINE' && a.salesPersonId !== user?.id) return false;
      if (allocFilter === 'ACTIVE' && a.status !== 'ACTIVE') return false;
      if (allocFilter === 'CLOSED' && a.status !== 'CLOSED') return false;
      if (allocFilter === 'REVERSED' && a.status !== 'REVERSED') return false;
      if (
        (allocFilter === 'LOSS' || allocFilter === 'MORE' || allocFilter === 'NORMAL') &&
        a.varianceStatus !== allocFilter
      ) {
        return false;
      }
      if (!q) return true;
      const prod = products.find((p) => p.id === a.productId);
      const cat = getCategoryName(prod?.categoryId);
      return (
        a.allocationCode.toLowerCase().includes(q) ||
        a.productId.toLowerCase().includes(q) ||
        a.salesPersonName.toLowerCase().includes(q) ||
        (prod?.name || '').toLowerCase().includes(q) ||
        (prod?.sku || '').toLowerCase().includes(q) ||
        (prod?.barcode || '').toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q)
      );
    });
  }, [branchScopedAllocations, usageScope, user?.id, allocFilter, search, products, categories]);

  const filteredRequisitions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return branchScopedRequisitions.filter((r) => {
      if (reqFilter !== 'ALL' && r.status !== reqFilter) return false;
      if (!q) return true;
      const prod = products.find((p) => p.id === r.productId);
      const cat = getCategoryName(prod?.categoryId);
      return (
        r.requestCode.toLowerCase().includes(q) ||
        r.productId.toLowerCase().includes(q) ||
        r.requestedByName.toLowerCase().includes(q) ||
        (prod?.name || '').toLowerCase().includes(q) ||
        (prod?.sku || '').toLowerCase().includes(q) ||
        (prod?.barcode || '').toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q)
      );
    });
  }, [branchScopedRequisitions, reqFilter, search, products, categories]);

  const availablePagination = useTablePagination(availableAllocations);
  const allocPagination = useTablePagination(filteredAllocations);
  const reqPagination = useTablePagination(filteredRequisitions);

  // Live preview when closing an allocation batch
  const closePreview = useMemo(() => {
    if (!closingAlloc) return null;
    const ret = Math.max(0, Math.min(closingAlloc.allocatedQty, Number(actualRemainingInput || 0)));
    const actualConsumed = Number((closingAlloc.allocatedQty - ret).toFixed(4));
    const diff = Number((closingAlloc.usedQty - actualConsumed).toFixed(4));
    if (diff < -0.0001) {
      const qty = Number(Math.abs(diff).toFixed(4));
      return {
        status: 'LOSS' as const,
        qty,
        amount: Number((qty * closingAlloc.unitCost).toFixed(2)),
        actualConsumed,
      };
    }
    if (diff > 0.0001) {
      const qty = Number(diff.toFixed(4));
      return {
        status: 'MORE' as const,
        qty,
        amount: Number((qty * closingAlloc.unitCost).toFixed(2)),
        actualConsumed,
      };
    }
    return {
      status: 'NORMAL' as const,
      qty: 0,
      amount: 0,
      actualConsumed,
    };
  }, [closingAlloc, actualRemainingInput]);

  const exportRows = filteredAllocations.map((a) => {
    const prod = products.find((p) => p.id === a.productId);
    const br = branches.find((b) => b.id === a.branchId);
    return {
      code: a.allocationCode,
      materialId: prod?.id || a.productId,
      material: prod?.name || a.productId,
      skuBarcode: prod ? `${prod.sku} / ${prod.barcode}` : '—',
      category: getCategoryName(prod?.categoryId),
      salesPerson: a.salesPersonName,
      branch: br?.name || a.branchId,
      allocated: `${a.allocatedQty} ${a.unit}`,
      used: `${a.usedQty} ${a.unit}`,
      remaining: `${a.remainingQty} ${a.unit}`,
      returned: `${a.returnedQty} ${a.unit}`,
      varianceStatus: a.varianceStatus,
      varianceQty: a.varianceQty > 0 ? `${a.varianceQty} ${a.unit}` : '0',
      varianceAmount: `${a.varianceAmount.toLocaleString()} ${currency}`,
      status: a.status,
      date: new Date(a.createdAt).toLocaleString(),
    };
  });

  const renderVarianceBadge = (a: SalesAllocation) => {
    if (a.varianceStatus === 'LOSS') {
      return (
        <div className="inline-flex flex-col">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 w-fit">
            <TrendingDown className="w-3 h-3" /> LOSS
          </span>
          <span className="text-[11px] font-mono text-red-600 dark:text-red-400 mt-0.5">
            -{a.varianceQty} {a.unit} ({a.varianceAmount.toLocaleString()} {currency})
          </span>
        </div>
      );
    }
    if (a.varianceStatus === 'MORE') {
      return (
        <div className="inline-flex flex-col">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 w-fit">
            <TrendingUp className="w-3 h-3" /> MORE (Profit)
          </span>
          <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
            +{a.varianceQty} {a.unit} (+{a.varianceAmount.toLocaleString()} {currency})
          </span>
        </div>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-black dark:bg-slate-800 dark:text-white border border-[var(--brand-primary)]/40">
        NORMAL
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{color: 'var(--brand-primary)'}}
          >
            Raw Materials Module
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            {canViewAll
              ? 'View available raw materials consumed by Recipes, approve requisitions, and monitor Loss / Normal / More variance across branches.'
              : 'View available raw materials for Recipes preparation, request stock from Inventory Officers, track My Usage, and close finished batches.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {can('requisitions', 'export') && (
            <ExportToolbar
              filename="guansa-raw-materials"
              title="Raw Materials Allocations & Variance Report"
              columns={[
                {header: 'Allocation Code', key: 'code'},
                {header: 'Raw Material ID', key: 'materialId'},
                {header: 'Raw Material', key: 'material'},
                {header: 'SKU / Barcode', key: 'skuBarcode'},
                {header: 'Category', key: 'category'},
                {header: 'Salesperson', key: 'salesPerson'},
                {header: 'Branch', key: 'branch'},
                {header: 'Approved', key: 'allocated'},
                {header: 'Used / Produced', key: 'used'},
                {header: 'Remaining', key: 'remaining'},
                {header: 'Returned', key: 'returned'},
                {header: 'Variance', key: 'varianceStatus'},
                {header: 'Var. Qty', key: 'varianceQty'},
                {header: `Var. Amount (${currency})`, key: 'varianceAmount'},
                {header: 'Status', key: 'status'},
              ]}
              rows={exportRows}
            />
          )}
          {can('requisitions', 'create') && (
            <button
              type="button"
              onClick={openRequestModal}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white hover:opacity-95 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Request Raw Material
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
          <p className="text-[11px] font-medium text-black dark:text-white">
            Pending Requests
          </p>
          <p className="text-xl font-bold font-mono mt-1 text-amber-600 dark:text-amber-400">
            {pendingCount}
          </p>
          <p className="text-[11px] text-black dark:text-white mt-0.5">
            Awaiting Inventory Officer
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
          <p className="text-[11px] font-medium text-black dark:text-white">
            Available Raw Material Batches
          </p>
          <p className="text-xl font-bold font-mono mt-1 text-black dark:text-white">
            {summary.activeCount}
          </p>
          <p className="text-[11px] text-black dark:text-white mt-0.5">
            {summary.totalAllocated} total units approved
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
          <p className="text-[11px] font-medium text-black dark:text-white">
            Used (Produced) / Remaining
          </p>
          <p className="text-xl font-bold font-mono mt-1" style={{color: 'var(--brand-primary)'}}>
            {summary.totalUsed} <span className="text-xs font-normal text-black dark:text-white">/ {summary.totalRemaining}</span>
          </p>
          <p className="text-[11px] text-black dark:text-white mt-0.5">
            Deducted on recipe preparation
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
          <p className="text-[11px] font-medium text-black dark:text-white">
            Loss Variance ({summary.lossCount})
          </p>
          <p className="text-xl font-bold font-mono mt-1 text-red-600 dark:text-red-400">
            {summary.lossAmount.toLocaleString()} {currency}
          </p>
          <p className="text-[11px] text-black dark:text-white mt-0.5">
            Physical use exceeded recipe yield
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 col-span-2 lg:col-span-1">
          <p className="text-[11px] font-medium text-black dark:text-white">
            Excess Yield / More ({summary.moreCount})
          </p>
          <p className="text-xl font-bold font-mono mt-1 text-emerald-600 dark:text-emerald-400">
            +{summary.moreAmount.toLocaleString()} {currency}
          </p>
          <p className="text-[11px] text-black dark:text-white mt-0.5">
            Produced above approved yield
          </p>
        </div>
      </div>

      {/* Section Context & Filters (Navigation is in Left Sidebar under Raw Materials) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
        <div className="flex items-center gap-2 text-sm font-bold text-black dark:text-white">
          {tab === 'available' && (
            <>
              <Boxes className="w-4 h-4 shrink-0" style={{color: 'var(--brand-primary)'}} />
              <span>Available Raw Material ({availableAllocations.length})</span>
            </>
          )}
          {tab === 'usage' && (
            <>
              <PackageCheck className="w-4 h-4 shrink-0" style={{color: 'var(--brand-primary)'}} />
              <span>My Usage ({branchScopedAllocations.length})</span>
            </>
          )}
          {tab === 'requests' && (
            <>
              <ClipboardList className="w-4 h-4 shrink-0" style={{color: 'var(--brand-primary)'}} />
              <span>Requisition Queue ({pendingCount} Pending)</span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
          <div className="relative min-w-[200px] max-w-xs w-full">
            <Search className="w-4 h-4 text-black dark:text-white absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, material, SKU, barcode, category..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <BranchFilterSelect value={branchFilter} onChange={setBranchFilter} />

          {tab === 'usage' && (
            <>
              {canViewAll && (
                <select
                  aria-label="Scope Filter"
                  value={usageScope}
                  onChange={(e) => setUsageScope(e.target.value as 'ALL' | 'MINE')}
                  className="px-3 py-2 text-xs font-medium rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                >
                  <option value="ALL">All Branch Staff</option>
                  <option value="MINE">My Usage Only</option>
                </select>
              )}
              <select
                value={allocFilter}
                onChange={(e) => setAllocFilter(e.target.value as AllocFilter)}
                className="px-3 py-2 text-xs font-medium rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                <option value="ALL">All Allocations</option>
                <option value="ACTIVE">Active Only</option>
                <option value="CLOSED">Closed Only</option>
                <option value="REVERSED">Reversed Only</option>
                <option value="LOSS">Loss Only</option>
                <option value="MORE">More / Profit Only</option>
                <option value="NORMAL">Normal Only</option>
              </select>
            </>
          )}
          {tab === 'requests' && (
            <select
              value={reqFilter}
              onChange={(e) => setReqFilter(e.target.value as ReqFilter)}
              className="px-3 py-2 text-xs font-medium rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending Approval</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="REVERSED">Reversed</option>
            </select>
          )}
        </div>
      </div>

      {/* Tab 1 (Default): Available Raw Material */}
      {tab === 'available' && (
        <>
          <TablePaginationBar
            totalItems={availablePagination.totalItems}
            startRecord={availablePagination.startRecord}
            endRecord={availablePagination.endRecord}
            currentPage={availablePagination.currentPage}
            totalPages={availablePagination.totalPages}
            pageSize={availablePagination.pageSize}
            onPageSizeChange={availablePagination.setPageSize}
            onPageChange={availablePagination.setCurrentPage}
          />
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
                  <th className="py-3.5 px-4">Raw Material ID</th>
                  <th className="py-3.5 px-4">Raw Material</th>
                  <th className="py-3.5 px-4">SKU / Barcode</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">Branch / Holder</th>
                  <th className="py-3.5 px-4 text-right">Approved</th>
                  <th className="py-3.5 px-4 text-right">Used / Produced</th>
                  <th className="py-3.5 px-4 text-right">Remaining</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm">
                {availablePagination.paginatedItems.map((a) => {
                  const prod = products.find((p) => p.id === a.productId);
                  const br = branches.find((b) => b.id === a.branchId);
                  const branchAvail = prod?.branchStocks?.[a.branchId] ?? 0;
                  const pctUsed =
                    a.allocatedQty > 0
                      ? Math.min(100, Math.round((a.usedQty / a.allocatedQty) * 100))
                      : 0;
                  const canCloseThis =
                    canViewAll ||
                    (can('requisitions', 'create') && a.salesPersonId === user?.id);

                  return (
                    <tr
                      key={a.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs font-semibold text-black dark:text-white">
                          {a.allocationCode}
                        </div>
                        <div className="text-[11px] font-mono text-black/80 dark:text-white/80">
                          {prod?.id || a.productId}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-xs font-semibold text-black dark:text-white">
                          {prod?.name || a.productId}
                        </div>
                        <div className="text-[11px] text-black dark:text-white">
                          Issued {new Date(a.createdAt).toLocaleDateString()} · {a.unitCost} {currency}/{a.unit}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-black dark:text-white">
                        <div>{prod?.sku || '—'}</div>
                        <div className="text-[11px] text-black/80 dark:text-white/80">
                          {prod?.barcode || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        {getCategoryName(prod?.categoryId)}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        <div className="font-semibold">{br?.code || a.branchId}</div>
                        <div className="text-[11px]">{a.salesPersonName}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-black dark:text-white">
                        {a.allocatedQty} {a.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-bold text-black dark:text-white">
                        {a.usedQty} {a.unit}
                        <div className="w-20 ml-auto h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 mt-1 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pctUsed}%`,
                              backgroundColor: 'var(--brand-primary)',
                            }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-black dark:text-white">
                        <div>
                          {a.remainingQty} {a.unit}
                        </div>
                        <div className="text-[10.5px] font-normal text-black/80 dark:text-white/80">
                          Store: {branchAvail} {a.unit}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingAlloc(a)}
                            className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="View recipe preparation usage breakdown"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canCloseThis && (
                            <button
                              type="button"
                              onClick={() => openCloseModal(a)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/60"
                              title="Mark raw material batch finished & calculate variance"
                            >
                              <Flag className="w-3.5 h-3.5" />
                              Finish Batch
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {availableAllocations.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      className="py-10 px-4 text-center text-xs text-black dark:text-white"
                    >
                      No active raw material allocations available in this branch yet. Click{' '}
                      <strong>Request Raw Material</strong> to request stock from the Inventory Officer.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Tab 2: My Usage (Allocations, Used & Variance) */}
      {tab === 'usage' && (
        <>
          <TablePaginationBar
            totalItems={allocPagination.totalItems}
            startRecord={allocPagination.startRecord}
            endRecord={allocPagination.endRecord}
            currentPage={allocPagination.currentPage}
            totalPages={allocPagination.totalPages}
            pageSize={allocPagination.pageSize}
            onPageSizeChange={allocPagination.setPageSize}
            onPageChange={allocPagination.setCurrentPage}
          />
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
                  <th className="py-3.5 px-4">Raw Material ID</th>
                  <th className="py-3.5 px-4">Raw Material</th>
                  <th className="py-3.5 px-4">SKU / Barcode</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">Salesperson</th>
                  <th className="py-3.5 px-4">Branch</th>
                  <th className="py-3.5 px-4 text-right">Approved</th>
                  <th className="py-3.5 px-4 text-right">Used / Produced</th>
                  <th className="py-3.5 px-4 text-right">Remaining</th>
                  <th className="py-3.5 px-4">Variance (Loss / Normal / More)</th>
                  <th className="py-3.5 px-4">State</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm">
                {allocPagination.paginatedItems.map((a) => {
                const prod = products.find((p) => p.id === a.productId);
                const br = branches.find((b) => b.id === a.branchId);
                const pctUsed =
                  a.allocatedQty > 0
                    ? Math.min(100, Math.round((a.usedQty / a.allocatedQty) * 100))
                    : 0;
                const canCloseThis =
                  a.status === 'ACTIVE' &&
                  (canViewAll ||
                    (can('requisitions', 'create') && a.salesPersonId === user?.id));

                return (
                  <tr
                    key={a.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-semibold text-black dark:text-white">
                        {a.allocationCode}
                      </div>
                      <div className="text-[11px] font-mono text-black/80 dark:text-white/80">
                        {prod?.id || a.productId}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-semibold text-black dark:text-white">
                        {prod?.name || a.productId}
                      </div>
                      <div className="text-[11px] font-mono text-black dark:text-white">
                        {new Date(a.createdAt).toLocaleDateString()} · {a.unitCost} {currency}/{a.unit}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-black dark:text-white">
                      <div>{prod?.sku || '—'}</div>
                      <div className="text-[11px] text-black/80 dark:text-white/80">
                        {prod?.barcode || '—'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-black dark:text-white">
                      {getCategoryName(prod?.categoryId)}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-black dark:text-white">
                      {a.salesPersonName}
                    </td>
                    <td className="py-3 px-4 text-xs text-black dark:text-white">
                      {br?.code || a.branchId}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-black dark:text-white">
                      {a.allocatedQty} {a.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-bold text-black dark:text-white">
                      {a.usedQty} {a.unit}
                      <div className="w-20 ml-auto h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 mt-1 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${pctUsed}%`,
                            backgroundColor:
                              a.varianceStatus === 'MORE'
                                ? '#10b981'
                                : a.varianceStatus === 'LOSS'
                                ? '#ef4444'
                                : 'var(--brand-primary)',
                          }}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-black dark:text-white">
                      {a.remainingQty} {a.unit}
                      {a.returnedQty > 0 && (
                        <div className="text-[10px] text-black dark:text-white">
                          Ret: {a.returnedQty} {a.unit}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">{renderVarianceBadge(a)}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          a.status === 'ACTIVE'
                            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                            : a.status === 'REVERSED'
                            ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
                            : 'bg-slate-100 text-black dark:bg-slate-800 dark:text-white'
                        }`}
                      >
                        {a.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingAlloc(a)}
                          className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="View sales usage breakdown"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canCloseThis && (
                          <button
                            type="button"
                            onClick={() => openCloseModal(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/60"
                            title="Mark raw material finished & calculate variance"
                          >
                            <Flag className="w-3.5 h-3.5" />
                            Finish Batch
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredAllocations.length === 0 && (
                <tr>
                  <td
                    colSpan={12}
                    className="py-10 px-4 text-center text-xs text-black dark:text-white"
                  >
                    No raw material allocations found yet. Click <strong>Request Raw Material</strong> to request stock from the Inventory Officer.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        </>
      )}

      {/* Tab 2: Requisitions Table */}
      {tab === 'requests' && (
        <>
          <TablePaginationBar
            totalItems={reqPagination.totalItems}
            startRecord={reqPagination.startRecord}
            endRecord={reqPagination.endRecord}
            currentPage={reqPagination.currentPage}
            totalPages={reqPagination.totalPages}
            pageSize={reqPagination.pageSize}
            onPageSizeChange={reqPagination.setPageSize}
            onPageChange={reqPagination.setCurrentPage}
          />
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
                  <th className="py-3.5 px-4">Request #</th>
                  <th className="py-3.5 px-4">Raw Material</th>
                  <th className="py-3.5 px-4">Branch</th>
                  <th className="py-3.5 px-4">Requested By</th>
                  <th className="py-3.5 px-4 text-right">Requested Qty</th>
                  <th className="py-3.5 px-4 text-right">Branch Avail.</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Controller Review</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm text-black dark:text-white">
                {reqPagination.paginatedItems.map((r) => {
                const prod = products.find((p) => p.id === r.productId);
                const br = branches.find((b) => b.id === r.branchId);
                const branchAvail = prod?.branchStocks?.[r.branchId] ?? 0;
                const canCancel =
                  (r.status === 'PENDING' && r.requestedById === user?.id && can('requisitions', 'create')) ||
                  can('requisitions', 'delete');

                const linkedAlloc = allocations.find(
                  (a) => a.id === r.allocationId || a.requisitionId === r.id
                );
                const canEditApprovedRow =
                  r.status === 'APPROVED' &&
                  canManageApproved &&
                  (!linkedAlloc || linkedAlloc.status === 'ACTIVE');
                const canReverseApprovedRow = r.status === 'APPROVED' && canManageApproved;

                return (
                  <tr
                    key={r.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-semibold">{r.requestCode}</div>
                      <div className="text-[11px] text-black dark:text-white">
                        {new Date(r.createdAt).toLocaleString()}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-semibold">{prod?.name || r.productId}</div>
                      <div className="text-[11px] font-mono text-black/80 dark:text-white/80">
                        {prod?.sku || '—'} / {prod?.barcode || '—'} · {getCategoryName(prod?.categoryId)}
                      </div>
                      {r.notes && (
                        <div className="text-[11px] text-black dark:text-white truncate max-w-[220px]">
                          {r.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-black dark:text-white">
                      {br?.name || r.branchId}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium">{r.requestedByName}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-bold">
                      {r.requestedQty} {r.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-black dark:text-white">
                      {branchAvail} {r.unit}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          r.status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : r.status === 'REJECTED'
                            ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                            : r.status === 'REVERSED'
                            ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-black dark:text-white">
                      {r.reviewedByName ? (
                        <div>
                          <span className="font-medium">{r.reviewedByName}</span>
                          {(r.status === 'APPROVED' || r.status === 'REVERSED') && (
                            <span className="ml-1 font-mono text-emerald-600 dark:text-emerald-400">
                              ({r.approvedQty} {r.unit})
                            </span>
                          )}
                          {r.reviewNotes && (
                            <div className="text-[11px] text-black dark:text-white">
                              {r.reviewNotes}
                            </div>
                          )}
                          {r.editedByName && (
                            <div className="text-[11px] text-[var(--brand-primary)] font-medium">
                              Edited by {r.editedByName}
                            </div>
                          )}
                          {r.status === 'REVERSED' && r.reversedByName && (
                            <div className="text-[11px] text-purple-700 dark:text-purple-300 font-medium">
                              Reversed by {r.reversedByName}
                              {r.reverseReason ? ` (${r.reverseReason})` : ''}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-black dark:text-white">Pending review</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {r.status === 'PENDING' && canApprove && (
                          <>
                            <button
                              type="button"
                              onClick={() => openReviewModal(r, 'APPROVED')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => openReviewModal(r, 'REJECTED')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-300"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </>
                        )}
                        {canEditApprovedRow && (
                          <button
                            type="button"
                            onClick={() => openEditApprovedModal(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-[var(--brand-primary)] text-[var(--brand-primary)] hover:bg-blue-50 dark:hover:bg-blue-950/40"
                            title="Edit approved quantity or details (Privileged)"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                        )}
                        {canReverseApprovedRow && (
                          <button
                            type="button"
                            onClick={() => openReverseModal(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-50 text-purple-700 hover:bg-purple-100 dark:bg-purple-950/50 dark:text-purple-300"
                            title="Reverse approved request & return remaining stock (Privileged)"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reverse
                          </button>
                        )}
                        {canCancel && r.status !== 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() => void handleCancelRequest(r)}
                            className="px-2 py-1 text-xs rounded-lg text-black dark:text-white hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredRequisitions.length === 0 && (
                <tr>
                  <td
                    colSpan={9}
                    className="py-10 px-4 text-center text-xs text-black dark:text-white"
                  >
                    No raw material requisitions match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        </>
      )}

      {/* Request Raw Material Modal */}
      <Modal
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        title="Request Raw Material from Stock Controller"
        subtitle="Approved quantities will be deducted from branch warehouse stock and credited to your sales counter."
        size="md"
      >
        <form onSubmit={handleSubmitRequest} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Raw Material / Ingredient
            </label>
            <select
              required
              value={reqProductId}
              onChange={(e) => setReqProductId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            >
              {modalRawMaterials.length === 0 ? (
                <option value="">No raw materials stocked in this branch yet</option>
              ) : (
                modalRawMaterials.map((p) => {
                  const brAvail = p.branchStocks?.[reqBranchId] ?? 0;
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.unit}) — Branch Stock: {brAvail} {p.unit}
                    </option>
                  );
                })
              )}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Source Branch
              </label>
              <select
                required
                value={reqBranchId}
                onChange={(e) => {
                  const nextBr = e.target.value;
                  setReqBranchId(nextBr);
                  const nextRaws = rawMaterials.filter((p) =>
                    hasProductInBranch(p, nextBr)
                  );
                  if (!nextRaws.some((p) => p.id === reqProductId)) {
                    setReqProductId(nextRaws[0]?.id || '');
                  }
                }}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                {allowedBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Requested Quantity ({products.find((p) => p.id === reqProductId)?.unit || 'Unit'})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={reqQty}
                onChange={(e) => setReqQty(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
          </div>
          {(() => {
            const selProd = products.find((p) => p.id === reqProductId);
            if (!selProd || !reqBranchId) return null;
            const branchAvail = selProd.branchStocks?.[reqBranchId] ?? 0;
            const myActive = allocations.find(
              (a) =>
                a.status === 'ACTIVE' &&
                a.salesPersonId === user?.id &&
                a.productId === reqProductId &&
                a.branchId === reqBranchId
            );
            const prevRemaining = myActive?.remainingQty ?? 0;
            const requestedNum = Math.max(0, Number(reqQty || 0) || 0);
            const combinedRemaining = Number((prevRemaining + requestedNum).toFixed(4));
            return (
              <div className="rounded-xl border border-[var(--brand-primary)]/60 bg-[var(--brand-primary)]/5 p-3 text-xs space-y-1 text-black dark:text-white font-mono">
                <div className="flex items-center justify-between">
                  <span>Branch Warehouse Stock:</span>
                  <strong>
                    {branchAvail} {selProd.unit}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>
                    Previous Active Remaining{myActive ? ` (${myActive.allocationCode})` : ''}:
                  </span>
                  <strong>
                    {prevRemaining} {selProd.unit}
                  </strong>
                </div>
                <div
                  className="flex items-center justify-between pt-1 border-t border-[var(--brand-primary)]/30 font-bold"
                  style={{color: 'var(--brand-primary)'}}
                >
                  <span>Combined Active Balance on Approval:</span>
                  <span>
                    {combinedRemaining} {selProd.unit}
                  </span>
                </div>
              </div>
            );
          })()}
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Notes / Purpose
            </label>
            <input
              type="text"
              value={reqNotes}
              onChange={(e) => setReqNotes(e.target.value)}
              placeholder="e.g. Morning tea & coffee counter shift"
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRequestOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !reqProductId || modalRawMaterials.length === 0}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-5 py-2 text-sm font-semibold rounded-xl text-white disabled:opacity-50"
            >
              {saving ? 'Sending...' : 'Submit Request'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Controller Approval / Rejection Modal */}
      <Modal
        open={Boolean(reviewingReq)}
        onClose={() => setReviewingReq(null)}
        title={
          reviewDecision === 'APPROVED'
            ? `Approve & Issue Stock — ${reviewingReq?.requestCode}`
            : `Reject Request — ${reviewingReq?.requestCode}`
        }
        subtitle={
          reviewingReq
            ? `Requested by ${reviewingReq.requestedByName} (${reviewingReq.requestedQty} ${reviewingReq.unit})`
            : undefined
        }
        size="sm"
      >
        {reviewingReq && (
          <form onSubmit={handleReviewSubmit} className="space-y-4">
            {reviewDecision === 'APPROVED' && (
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Approved Issue Quantity ({reviewingReq.unit})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={reviewQty}
                  onChange={(e) => setReviewQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                />
                <p className="text-[11px] text-black dark:text-white mt-1">
                  Branch stock available:{' '}
                  <strong>
                    {products.find((p) => p.id === reviewingReq.productId)?.branchStocks?.[
                      reviewingReq.branchId
                    ] ?? 0}{' '}
                    {reviewingReq.unit}
                  </strong>
                </p>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Controller Notes
              </label>
              <input
                type="text"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder={
                  reviewDecision === 'APPROVED'
                    ? 'Issued from warehouse shelf'
                    : 'Reason for rejection'
                }
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReviewingReq(null)}
                className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{
                  backgroundColor:
                    reviewDecision === 'APPROVED' ? 'var(--brand-btn)' : '#dc2626',
                }}
                className="px-5 py-2 text-sm font-semibold rounded-xl text-white disabled:opacity-50"
              >
                {saving
                  ? 'Processing...'
                  : reviewDecision === 'APPROVED'
                  ? 'Confirm & Issue Stock'
                  : 'Confirm Rejection'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Finish / Close Batch Modal with Live Variance Preview */}
      <Modal
        open={Boolean(closingAlloc)}
        onClose={() => setClosingAlloc(null)}
        title={`Finish Raw Material Batch — ${closingAlloc?.allocationCode}`}
        subtitle="Enter unused physical stock returned to warehouse (leave 0 if all issued material is finished) to compute Loss / Normal / More variance."
        size="md"
      >
        {closingAlloc && closePreview && (
          <form onSubmit={handleCloseSubmit} className="space-y-4">
            <div className="grid grid-cols-3 gap-3 text-xs rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800/50 p-3 text-black dark:text-white">
              <div>
                <p className="text-black dark:text-white">Issued Qty</p>
                <p className="font-mono font-bold text-sm">
                  {closingAlloc.allocatedQty} {closingAlloc.unit}
                </p>
              </div>
              <div>
                <p className="text-black dark:text-white">Used by Sales</p>
                <p className="font-mono font-bold text-sm">
                  {closingAlloc.usedQty} {closingAlloc.unit}
                </p>
              </div>
              <div>
                <p className="text-black dark:text-white">Book Remaining</p>
                <p className="font-mono font-bold text-sm">
                  {closingAlloc.remainingQty} {closingAlloc.unit}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Physical Remaining Returned to Stock ({closingAlloc.unit})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max={closingAlloc.allocatedQty}
                value={actualRemainingInput}
                onChange={(e) => setActualRemainingInput(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
              <p className="text-[11px] text-black dark:text-white mt-1">
                Leave at <strong>0</strong> if the entire {closingAlloc.allocatedQty} {closingAlloc.unit} was physically finished. Any returned amount is credited back to branch warehouse stock.
              </p>
            </div>

            {/* Live Variance Calculation Box */}
            <div
              className={`rounded-xl border p-3.5 text-xs ${
                closePreview.status === 'LOSS'
                  ? 'border-red-200 bg-red-50/70 text-red-900 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200'
                  : closePreview.status === 'MORE'
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                  : 'border-[var(--brand-primary)] bg-white text-black dark:bg-slate-800/50 dark:text-white'
              }`}
            >
              <div className="flex items-center justify-between font-semibold">
                <span>Calculated Variance Status: {closePreview.status}</span>
                <span className="font-mono">
                  {closePreview.status === 'LOSS'
                    ? `-${closePreview.qty} ${closingAlloc.unit} (-${closePreview.amount.toLocaleString()} ${currency})`
                    : closePreview.status === 'MORE'
                    ? `+${closePreview.qty} ${closingAlloc.unit} (+${closePreview.amount.toLocaleString()} ${currency})`
                    : `0 ${closingAlloc.unit}`}
                </span>
              </div>
              <p className="mt-1 opacity-90">
                {closePreview.status === 'LOSS'
                  ? `Physical consumption (${closePreview.actualConsumed} ${closingAlloc.unit}) exceeded recipe-expected sales usage (${closingAlloc.usedQty} ${closingAlloc.unit}), resulting in a loss of ${closePreview.amount.toLocaleString()} ${currency}.`
                  : closePreview.status === 'MORE'
                  ? `Sales achieved ${closingAlloc.usedQty} ${closingAlloc.unit} recipe value from ${closePreview.actualConsumed} ${closingAlloc.unit} physical stock — excess yield profit of +${closePreview.amount.toLocaleString()} ${currency}.`
                  : 'Sales recipe consumption matches physical material consumption.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Closure Notes
              </label>
              <input
                type="text"
                value={closeNotes}
                onChange={(e) => setCloseNotes(e.target.value)}
                placeholder="e.g. Shift end batch finished"
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setClosingAlloc(null)}
                className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{backgroundColor: 'var(--brand-btn)'}}
                className="px-5 py-2 text-sm font-semibold rounded-xl text-white disabled:opacity-50"
              >
                {saving ? 'Closing...' : 'Close Batch & Record Variance'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Allocation Usage Breakdown Modal */}
      <Modal
        open={Boolean(viewingAlloc)}
        onClose={() => setViewingAlloc(null)}
        title={`Usage & Variance Breakdown — ${viewingAlloc?.allocationCode}`}
        size="md"
      >
        {viewingAlloc && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs rounded-xl border border-[var(--brand-primary)] p-3 bg-white dark:bg-slate-800/40 text-black dark:text-white">
              <div>
                <p className="text-black dark:text-white">Issued</p>
                <p className="font-mono font-bold">
                  {viewingAlloc.allocatedQty} {viewingAlloc.unit}
                </p>
              </div>
              <div>
                <p className="text-black dark:text-white">Used (Sales)</p>
                <p className="font-mono font-bold">
                  {viewingAlloc.usedQty} {viewingAlloc.unit}
                </p>
              </div>
              <div>
                <p className="text-black dark:text-white">Remaining</p>
                <p className="font-mono font-bold">
                  {viewingAlloc.remainingQty} {viewingAlloc.unit}
                </p>
              </div>
              <div>
                <p className="text-black dark:text-white">Variance</p>
                <div className="mt-0.5">{renderVarianceBadge(viewingAlloc)}</div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-black dark:text-white">
                Linked POS Sales Deductions ({viewingAlloc.usageHistory.length})
              </p>
              {viewingAlloc.usageHistory.length === 0 ? (
                <p className="text-xs text-black dark:text-white py-4 text-center border border-dashed border-[var(--brand-primary)] rounded-xl">
                  No sales recorded against this raw material batch yet.
                </p>
              ) : (
                <div className="max-h-64 overflow-y-auto border border-[var(--brand-primary)] rounded-xl divide-y divide-[var(--brand-primary)]/20 text-xs text-black dark:text-white">
                  {viewingAlloc.usageHistory.map((u, i) => (
                    <div key={i} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold">{u.invoiceNumber}</span>
                        <span className="text-black dark:text-white ml-2">
                          {u.finishedQty} × {u.finishedProductName}
                        </span>
                        <div className="text-[11px] text-black dark:text-white">
                          {new Date(u.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-black dark:text-white shrink-0">
                        -{u.ingredientUsedQty} {viewingAlloc.unit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Reverse Approved Request Modal (Super Admin / Privileged) */}
      <Modal
        open={Boolean(reversingReq)}
        onClose={() => setReversingReq(null)}
        title={`Reverse Approved Request — ${reversingReq?.requestCode}`}
        subtitle="Unconsumed allocated stock will be returned to the source branch warehouse and logged in the Audit Trail."
        size="sm"
      >
        {reversingReq && (() => {
          const linkedAlloc = allocations.find(
            (a) => a.id === reversingReq.allocationId || a.requisitionId === reversingReq.id
          );
          const returnable = linkedAlloc
            ? linkedAlloc.status === 'ACTIVE'
              ? Math.max(0, Number((linkedAlloc.allocatedQty - linkedAlloc.usedQty).toFixed(4)))
              : 0
            : Number(reversingReq.approvedQty ?? reversingReq.requestedQty);
          return (
            <form onSubmit={handleReverseApprovedSubmit} className="space-y-4">
              <div className="rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800/50 p-3 text-xs space-y-1 text-black dark:text-white">
                <div>
                  Issued to: <strong>{reversingReq.requestedByName}</strong>
                </div>
                <div>
                  Approved Qty:{' '}
                  <strong className="font-mono">
                    {reversingReq.approvedQty} {reversingReq.unit}
                  </strong>
                  {linkedAlloc && (
                    <span className="ml-2 font-mono">
                      (Used in POS: {linkedAlloc.usedQty} {reversingReq.unit})
                    </span>
                  )}
                </div>
                <div className="text-purple-700 dark:text-purple-300 font-semibold">
                  Stock returned to branch warehouse: {returnable} {reversingReq.unit}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Reversal Reason
                </label>
                <input
                  type="text"
                  required
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder="e.g. Incorrect quantity approved or shift cancelled"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReversingReq(null)}
                  className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold rounded-xl bg-purple-600 hover:bg-purple-700 text-white disabled:opacity-50"
                >
                  {saving ? 'Reversing...' : 'Confirm Reversal'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      {/* Edit Approved Request Modal (Super Admin / Privileged) */}
      <Modal
        open={Boolean(editingApprovedReq)}
        onClose={() => setEditingApprovedReq(null)}
        title={`Edit Approved Request — ${editingApprovedReq?.requestCode}`}
        subtitle="Adjust approved quantity, material, or branch. Branch warehouse and allocation balances are reconciled automatically."
        size="md"
      >
        {editingApprovedReq && (() => {
          const linkedAlloc = allocations.find(
            (a) =>
              a.id === editingApprovedReq.allocationId ||
              a.requisitionId === editingApprovedReq.id
          );
          const posUsedQty = linkedAlloc?.usedQty ?? 0;
          const lockedMaterialOrBranch = posUsedQty > 0;
          const selectedProd = products.find((p) => p.id === editApprovedProductId);
          return (
            <form onSubmit={handleEditApprovedSubmit} className="space-y-4">
              {lockedMaterialOrBranch && (
                <div className="rounded-xl border border-amber-300 bg-amber-50/80 dark:border-amber-800 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                  POS sales have already consumed{' '}
                  <strong className="font-mono">
                    {posUsedQty} {editingApprovedReq.unit}
                  </strong>{' '}
                  from this allocation. Approved quantity must remain at least{' '}
                  <strong className="font-mono">
                    {posUsedQty} {editingApprovedReq.unit}
                  </strong>
                  , and material/branch cannot be swapped.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Raw Material
                </label>
                <select
                  required
                  disabled={lockedMaterialOrBranch}
                  value={editApprovedProductId}
                  onChange={(e) => setEditApprovedProductId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white disabled:opacity-60"
                >
                  {rawMaterials.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.unit}) — Branch Stock: {p.branchStocks?.[editApprovedBranchId] ?? 0} {p.unit}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                    Source Branch
                  </label>
                  <select
                    required
                    disabled={lockedMaterialOrBranch}
                    value={editApprovedBranchId}
                    onChange={(e) => setEditApprovedBranchId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white disabled:opacity-60"
                  >
                    {allowedBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                    Approved Quantity ({selectedProd?.unit || editingApprovedReq.unit})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={Math.max(0.01, posUsedQty)}
                    required
                    value={editApprovedQty}
                    onChange={(e) => setEditApprovedQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Controller / Admin Notes
                </label>
                <input
                  type="text"
                  value={editApprovedNotes}
                  onChange={(e) => setEditApprovedNotes(e.target.value)}
                  placeholder="Reason for adjusting approved allocation"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingApprovedReq(null)}
                  className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{backgroundColor: 'var(--brand-btn)'}}
                  className="px-5 py-2 text-sm font-semibold rounded-xl text-white disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Approved Changes'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>
    </div>
  );
};
