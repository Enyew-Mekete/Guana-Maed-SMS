import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {
  ArrowLeftRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  History,
  Layers,
  PackageCheck,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, getErrorMessage} from '../lib/api.ts';
import type {Purchase, PurchaseStatus} from '../types/index.ts';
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

type InventoryTab =
  | 'current'
  | 'receiveQueue'
  | 'batches'
  | 'movements'
  | 'transfers'
  | 'health';

type HealthSubTab = 'low' | 'dead' | 'fast' | 'slow' | 'expired';
type QueueStatusFilter = 'QUEUE' | 'ALL' | PurchaseStatus;

const QUEUE_STATUS_META: Record<PurchaseStatus, {label: string; cls: string}> = {
  DRAFT: {
    label: 'Draft',
    cls: 'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
  },
  PENDING_VERIFICATION: {
    label: 'Pending Verification',
    cls: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  },
  VERIFIED: {
    label: 'Verified (Ready)',
    cls: 'border-[#0787F5] bg-[#0787F5]/10 text-[#0787F5] dark:bg-[#0787F5]/20 dark:text-sky-300',
  },
  RECEIVED: {
    label: 'Received (In Stock)',
    cls: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  },
  REJECTED: {
    label: 'Rejected',
    cls: 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200',
  },
};

export const InventoryPage: React.FC = () => {
  const {
    user,
    data,
    isOnline,
    can,
    allowedBranches,
    hasAllBranches,
    refreshData,
    queueOfflineAction,
  } = useAuth();
  const {toast, confirm} = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const {branchFilter, setBranchFilter, effectiveAllowedBranchIds} = useBranchFilter();

  const [tab, setTab] = useState<InventoryTab>('current');
  const [healthTab, setHealthTab] = useState<HealthSubTab>('low');
  const [queueFilter, setQueueFilter] = useState<QueueStatusFilter>('QUEUE');
  const [search, setSearch] = useState('');

  // Stock Receive / Out / Transfer Modals
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [outOpen, setOutOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Stock Receive Queue Modals
  const [inspectingPurchase, setInspectingPurchase] = useState<Purchase | null>(null);
  const [rejectingPurchase, setRejectingPurchase] = useState<Purchase | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  // Form states
  const [productId, setProductId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [fromBranchId, setFromBranchId] = useState('');
  const [toBranchId, setToBranchId] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [unitCost, setUnitCost] = useState('');
  const [receiveType, setReceiveType] = useState('GRN_RECEIVE');
  const [outType, setOutType] = useState('INTERNAL_CONSUMPTION');
  const [reference, setReference] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [reason, setReason] = useState('');

  const products = data?.products || [];
  const categories = data?.categories || [];
  const allBranches = data?.branches || [];
  const batches = data?.batches || [];
  const movements = data?.movements || [];
  const transfers = data?.transfers || [];
  const purchases = data?.purchases || [];
  const currency = data?.config?.company?.currency || 'ETB';
  const nearExpiryDays = data?.config?.notifications?.nearExpiryDays || 14;

  const getCategoryName = useCallback(
    (categoryId?: string) =>
      categories.find((c) => c.id === categoryId)?.name || 'Uncategorized',
    [categories]
  );

  // Inventory tracks Raw Materials only; recipe-created / finished products belong in Products
  const rawMaterials = useMemo(
    () => products.filter((p) => !p.isFinishedGood && !p.deletedAt),
    [products]
  );

  const rawMaterialById = useMemo(
    () => new Map(rawMaterials.map((p) => [p.id, p])),
    [rawMaterials]
  );

  const displayedBranchColumns = useMemo(() => {
    if (branchFilter === 'ALL') return allowedBranches;
    return allowedBranches.filter((b) => b.id === branchFilter);
  }, [allowedBranches, branchFilter]);

  const defaultBranchId =
    (branchFilter !== 'ALL' ? branchFilter : '') ||
    allowedBranches.find((b) => b.id === user?.branchId)?.id ||
    allowedBranches[0]?.id ||
    user?.branchId ||
    '';

  const openReceive = useCallback(() => {
    setProductId(rawMaterials[0]?.id || '');
    setBranchId(defaultBranchId);
    setQuantity('10');
    setUnitCost(String(rawMaterials[0]?.costPrice || ''));
    setReceiveType('GRN_RECEIVE');
    setReference(`GRN-${Date.now().toString().slice(-5)}`);
    setBatchNumber(`BCH-${Date.now().toString().slice(-5)}`);
    setExpiryDate('');
    setReason('');
    setReceiveOpen(true);
  }, [rawMaterials, defaultBranchId]);

  const openOut = useCallback(() => {
    const stocked = rawMaterials.filter((p) =>
      defaultBranchId ? (p.branchStocks?.[defaultBranchId] ?? 0) > 0 : p.currentQty > 0
    );
    setProductId(stocked[0]?.id || '');
    setBranchId(defaultBranchId);
    setQuantity('1');
    setOutType('INTERNAL_CONSUMPTION');
    setReference(`OUT-${Date.now().toString().slice(-5)}`);
    setReason('');
    setOutOpen(true);
  }, [rawMaterials, defaultBranchId]);

  const openTransfer = useCallback(() => {
    const stocked = rawMaterials.filter((p) =>
      defaultBranchId ? (p.branchStocks?.[defaultBranchId] ?? 0) > 0 : p.currentQty > 0
    );
    setProductId(stocked[0]?.id || '');
    setFromBranchId(defaultBranchId);
    setToBranchId(
      allBranches.find((b) => b.id !== defaultBranchId)?.id ||
        allowedBranches[1]?.id ||
        defaultBranchId
    );
    setQuantity('5');
    setReason('');
    setTransferOpen(true);
  }, [rawMaterials, defaultBranchId, allBranches, allowedBranches]);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'receiveQueue') {
      setTab('receiveQueue');
    }
    const action = searchParams.get('action');
    if (!action) return;
    if (action === 'receive' && can('inventory', 'create')) {
      openReceive();
      setSearchParams({}, {replace: true});
    } else if (action === 'transfer' && can('inventory', 'update')) {
      openTransfer();
      setSearchParams({}, {replace: true});
    } else if (action === 'out' && can('inventory', 'update')) {
      openOut();
      setSearchParams({}, {replace: true});
    }
  }, [searchParams, setSearchParams, can, openReceive, openTransfer, openOut]);

  const matchesBranchScope = useCallback(
    (bId: string) => {
      if (branchFilter !== 'ALL') return bId === branchFilter;
      return hasAllBranches || effectiveAllowedBranchIds.has(bId);
    },
    [branchFilter, hasAllBranches, effectiveAllowedBranchIds]
  );

  const getScopedProductQty = useCallback(
    (p: (typeof products)[number]) => {
      if (branchFilter !== 'ALL') return p.branchStocks?.[branchFilter] ?? 0;
      if (hasAllBranches) return p.currentQty;
      return allowedBranches.reduce(
        (sum, b) => sum + (p.branchStocks?.[b.id] ?? 0),
        0
      );
    },
    [branchFilter, hasAllBranches, allowedBranches]
  );

  const handleReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      productId,
      branchId,
      quantity: Number(quantity),
      unitCost: unitCost ? Number(unitCost) : undefined,
      receiveType,
      reference,
      batchNumber,
      expiryDate: expiryDate || null,
      reason,
    };
    try {
      if (!isOnline) {
        queueOfflineAction('STOCK_RECEIVE', payload, (prev) => ({
          ...prev,
          products: prev.products.map((p) =>
            p.id === productId
              ? {
                  ...p,
                  currentQty: Number((p.currentQty + Number(quantity)).toFixed(3)),
                  branchStocks: {
                    ...p.branchStocks,
                    [branchId]: Number(
                      ((p.branchStocks[branchId] ?? 0) + Number(quantity)).toFixed(3)
                    ),
                  },
                }
              : p
          ),
        }));
        toast('Queued Offline', 'GRN receipt saved locally and queued for sync.', 'warning');
        setReceiveOpen(false);
        return;
      }
      await api.post('/inventory/receive', payload);
      toast('Stock Received', `Recorded ${receiveType} (${reference}).`, 'success');
      setReceiveOpen(false);
      await refreshData();
    } catch (err) {
      toast('Receive Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStockOut = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      productId,
      branchId,
      quantity: Number(quantity),
      outType,
      reference,
      reason,
    };
    try {
      if (!isOnline) {
        queueOfflineAction('STOCK_OUT', {...payload, movementType: outType}, (prev) => ({
          ...prev,
          products: prev.products.map((p) =>
            p.id === productId
              ? {
                  ...p,
                  currentQty: Number((p.currentQty - Number(quantity)).toFixed(3)),
                }
              : p
          ),
        }));
        toast('Queued Offline', 'Stock deduction queued for sync.', 'warning');
        setOutOpen(false);
        return;
      }
      await api.post('/inventory/out', payload);
      toast('Stock Issued', `Recorded ${outType} (${reference}).`, 'success');
      setOutOpen(false);
      await refreshData();
    } catch (err) {
      toast('Stock Out Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/inventory/transfer', {
        fromBranchId,
        toBranchId,
        productId,
        quantity: Number(quantity),
        notes: reason,
      });
      toast('Transfer Completed', 'Stock transferred between branches.', 'success');
      setTransferOpen(false);
      await refreshData();
    } catch (err) {
      toast('Transfer Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  // ==================== STOCK RECEIVE QUEUE ACTIONS ====================
  const handleVerifyPurchase = async (purchase: Purchase) => {
    setSaving(true);
    try {
      await api.put(`/purchases/${purchase.id}/verify`);
      toast(
        'Purchase Verified',
        `${purchase.grnNumber} marked as Verified. Click Confirm Receipt to post items into branch stock.`,
        'success'
      );
      await refreshData();
    } catch (err) {
      toast('Verification Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReceipt = async (purchase: Purchase) => {
    const branchName =
      allBranches.find((b) => b.id === purchase.branchId)?.name || purchase.branchId;
    const ok = await confirm({
      title: `Confirm Stock Receipt — ${purchase.grnNumber}`,
      message: `Confirm physical delivery of ${purchase.items.length} line item(s) from "${purchase.supplierName}" into ${branchName}? This will immediately increase branch stock balances and create batches.`,
      confirmLabel: 'Confirm & Update Stock',
      variant: 'primary',
    });
    if (!ok) return;
    setSaving(true);
    try {
      await api.put(`/purchases/${purchase.id}/confirm-receipt`);
      toast(
        'Stock Received & Posted',
        `${purchase.grnNumber} confirmed. Branch inventory stock and batches updated.`,
        'success'
      );
      setInspectingPurchase(null);
      await refreshData();
    } catch (err) {
      toast('Confirm Receipt Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRejectPurchaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingPurchase) return;
    if (!rejectionReason.trim()) {
      toast('Rejection Reason Required', 'Please specify why this purchase receipt was rejected.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await api.put(`/purchases/${rejectingPurchase.id}/reject`, {
        rejectionReason: rejectionReason.trim(),
      });
      toast(
        'Receipt Rejected',
        `${rejectingPurchase.grnNumber} rejected. Inventory stock remains unchanged.`,
        'info'
      );
      setRejectingPurchase(null);
      setRejectionReason('');
      setInspectingPurchase(null);
      await refreshData();
    } catch (err) {
      toast('Rejection Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  // ==================== SCOPED & FILTERED DATASETS ====================
  const q = search.trim().toLowerCase();

  const productExistsInScope = useCallback(
    (p: (typeof products)[number]) => {
      if (branchFilter !== 'ALL') return hasProductInBranch(p, branchFilter);
      if (hasAllBranches) return true;
      return allowedBranches.some((b) => hasProductInBranch(p, b.id));
    },
    [branchFilter, hasAllBranches, allowedBranches]
  );

  const scopedRawMaterials = useMemo(
    () => rawMaterials.filter(productExistsInScope),
    [rawMaterials, productExistsInScope]
  );

  const stockOutProducts = useMemo(
    () =>
      rawMaterials.filter((p) =>
        branchId ? (p.branchStocks?.[branchId] ?? 0) > 0 : p.currentQty > 0
      ),
    [rawMaterials, branchId]
  );

  const transferSourceProducts = useMemo(
    () =>
      rawMaterials.filter((p) =>
        fromBranchId ? (p.branchStocks?.[fromBranchId] ?? 0) > 0 : p.currentQty > 0
      ),
    [rawMaterials, fromBranchId]
  );

  const filteredCurrentProducts = useMemo(() => {
    return scopedRawMaterials.filter((p) => {
      if (!q) return true;
      const catName = getCategoryName(p.categoryId).toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        catName.includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
  }, [scopedRawMaterials, q, getCategoryName]);

  const branchScopedPurchases = useMemo(
    () => purchases.filter((p) => !p.deletedAt && matchesBranchScope(p.branchId)),
    [purchases, matchesBranchScope]
  );

  const queueCounters = useMemo(
    () => ({
      pending: branchScopedPurchases.filter(
        (p) => (p.status || 'RECEIVED') === 'PENDING_VERIFICATION'
      ).length,
      verified: branchScopedPurchases.filter((p) => p.status === 'VERIFIED').length,
      received: branchScopedPurchases.filter((p) => (p.status || 'RECEIVED') === 'RECEIVED')
        .length,
      rejected: branchScopedPurchases.filter((p) => p.status === 'REJECTED').length,
    }),
    [branchScopedPurchases]
  );

  const filteredQueuePurchases = useMemo(() => {
    return branchScopedPurchases.filter((p) => {
      const status = p.status || 'RECEIVED';
      if (status === 'DRAFT') return false;
      if (queueFilter === 'QUEUE') {
        if (status !== 'PENDING_VERIFICATION' && status !== 'VERIFIED' && status !== 'REJECTED') {
          return false;
        }
      } else if (queueFilter !== 'ALL' && status !== queueFilter) {
        return false;
      }
      if (!q) return true;
      const itemMatch = p.items.some((it) => {
        const prod = products.find((x) => x.id === it.productId);
        return (
          (it.materialName || '').toLowerCase().includes(q) ||
          (it.categoryName || '').toLowerCase().includes(q) ||
          (it.sku || '').toLowerCase().includes(q) ||
          (it.barcode || '').toLowerCase().includes(q) ||
          (prod &&
            (prod.name.toLowerCase().includes(q) ||
              prod.sku.toLowerCase().includes(q) ||
              prod.barcode.toLowerCase().includes(q)))
        );
      });
      return (
        p.grnNumber.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        p.createdBy.toLowerCase().includes(q) ||
        itemMatch
      );
    });
  }, [branchScopedPurchases, queueFilter, q, products]);

  const filteredBatches = useMemo(() => {
    return batches.filter((b) => {
      const prod = rawMaterialById.get(b.productId);
      if (!prod) return false;
      if (!matchesBranchScope(b.branchId)) return false;
      if (!q) return true;
      const catName = getCategoryName(prod.categoryId).toLowerCase();
      return (
        b.batchNumber.toLowerCase().includes(q) ||
        prod.name.toLowerCase().includes(q) ||
        catName.includes(q) ||
        prod.sku.toLowerCase().includes(q) ||
        prod.barcode.toLowerCase().includes(q)
      );
    });
  }, [batches, matchesBranchScope, q, rawMaterialById, getCategoryName]);

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      const prod = rawMaterialById.get(m.productId);
      if (!prod) return false;
      if (!matchesBranchScope(m.branchId)) return false;
      if (!q) return true;
      const catName = getCategoryName(prod.categoryId).toLowerCase();
      return (
        m.type.toLowerCase().includes(q) ||
        m.reference.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q) ||
        prod.name.toLowerCase().includes(q) ||
        catName.includes(q) ||
        prod.sku.toLowerCase().includes(q) ||
        prod.barcode.toLowerCase().includes(q)
      );
    });
  }, [movements, matchesBranchScope, q, rawMaterialById, getCategoryName]);

  const filteredTransfers = useMemo(() => {
    return transfers.filter((t) => {
      const prod = rawMaterialById.get(t.productId);
      if (!prod) return false;
      if (branchFilter !== 'ALL') {
        if (t.fromBranchId !== branchFilter && t.toBranchId !== branchFilter) return false;
      } else if (!hasAllBranches) {
        if (
          !effectiveAllowedBranchIds.has(t.fromBranchId) &&
          !effectiveAllowedBranchIds.has(t.toBranchId)
        ) {
          return false;
        }
      }
      if (!q) return true;
      const catName = getCategoryName(prod.categoryId).toLowerCase();
      return (
        t.transferCode.toLowerCase().includes(q) ||
        prod.name.toLowerCase().includes(q) ||
        catName.includes(q) ||
        prod.sku.toLowerCase().includes(q) ||
        prod.barcode.toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q)
      );
    });
  }, [
    transfers,
    branchFilter,
    hasAllBranches,
    effectiveAllowedBranchIds,
    q,
    rawMaterialById,
    getCategoryName,
  ]);

  // Scoped Raw Material Inventory Health Analytics
  const healthLists = useMemo(() => {
    const scopedMovements = movements.filter(
      (m) => matchesBranchScope(m.branchId) && rawMaterialById.has(m.productId)
    );
    const scopedBatches = batches.filter(
      (b) => matchesBranchScope(b.branchId) && rawMaterialById.has(b.productId)
    );

    const consumedCounts = new Map<string, number>();
    for (const m of scopedMovements) {
      if (m.quantity < 0 && m.type !== 'TRANSFER_OUT') {
        consumedCounts.set(
          m.productId,
          Number(((consumedCounts.get(m.productId) || 0) + Math.abs(m.quantity)).toFixed(2))
        );
      }
    }
    const low = scopedRawMaterials.filter((p) => getScopedProductQty(p) <= p.reorderLevel);
    const dead = scopedRawMaterials.filter(
      (p) =>
        getScopedProductQty(p) > 0 &&
        !scopedMovements.some((m) => m.productId === p.id && m.quantity < 0)
    );
    const fast = [...scopedRawMaterials]
      .filter((p) => (consumedCounts.get(p.id) || 0) > 0)
      .sort((a, b) => (consumedCounts.get(b.id) || 0) - (consumedCounts.get(a.id) || 0));
    const slow = scopedRawMaterials.filter(
      (p) => (consumedCounts.get(p.id) || 0) <= 5 && getScopedProductQty(p) > 0
    );
    const expired = scopedBatches.filter(
      (b) =>
        b.expiryDate &&
        new Date(b.expiryDate).getTime() <= Date.now() + nearExpiryDays * 86400000
    );
    return {low, dead, fast, slow, expired, consumedCounts};
  }, [
    scopedRawMaterials,
    rawMaterialById,
    movements,
    batches,
    nearExpiryDays,
    matchesBranchScope,
    getScopedProductQty,
  ]);

  const activeHealthProducts = useMemo(() => {
    if (healthTab === 'expired') return [];
    const base = healthLists[healthTab];
    if (!q) return base;
    return base.filter((p) => {
      const catName = getCategoryName(p.categoryId).toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        catName.includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
  }, [healthLists, healthTab, q, getCategoryName]);

  const activeHealthExpired = useMemo(() => {
    if (healthTab !== 'expired') return [];
    if (!q) return healthLists.expired;
    return healthLists.expired.filter((b) => {
      const p = rawMaterialById.get(b.productId);
      const catName = p ? getCategoryName(p.categoryId).toLowerCase() : '';
      return (
        b.batchNumber.toLowerCase().includes(q) ||
        (p?.name || '').toLowerCase().includes(q) ||
        catName.includes(q) ||
        (p?.sku || '').toLowerCase().includes(q) ||
        (p?.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [healthLists.expired, healthTab, q, rawMaterialById, getCategoryName]);

  // Pagination hooks per tab
  const currentPagination = useTablePagination(filteredCurrentProducts);
  const queuePagination = useTablePagination(filteredQueuePurchases);
  const batchesPagination = useTablePagination(filteredBatches);
  const movementsPagination = useTablePagination(filteredMovements);
  const transfersPagination = useTablePagination(filteredTransfers);
  const healthProductPagination = useTablePagination(activeHealthProducts);
  const healthExpiredPagination = useTablePagination(activeHealthExpired);

  const totalCostVal = scopedRawMaterials.reduce(
    (s, p) => s + getScopedProductQty(p) * p.costPrice,
    0
  );

  const exportRows = filteredCurrentProducts.map((p) => {
    const qty = getScopedProductQty(p);
    return {
      sku: p.sku,
      name: p.name,
      category: getCategoryName(p.categoryId),
      unit: p.unit,
      qty,
      costPrice: p.costPrice,
      valuation: Number((qty * p.costPrice).toFixed(2)),
      reorderLevel: p.reorderLevel,
    };
  });

  const canVerifyOrConfirm = can('inventory', 'update');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{color: 'var(--brand-primary)'}}
          >
            Raw Materials Inventory, Batches & Branch Transfers
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            Raw Materials Stock Valuation:{' '}
            <span className="font-mono font-semibold tabular-nums">
              {Math.round(totalCostVal).toLocaleString()} {currency}
            </span>{' '}
            cost · Recipe-created items live in Products
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportToolbar
            filename="guansa-raw-materials-inventory"
            title="Raw Materials Inventory Valuation Report"
            columns={[
              {header: 'SKU', key: 'sku'},
              {header: 'Raw Material', key: 'name'},
              {header: 'Category', key: 'category'},
              {header: 'Unit', key: 'unit'},
              {header: 'Quantity', key: 'qty'},
              {header: 'Unit Cost', key: 'costPrice'},
              {header: 'Valuation', key: 'valuation'},
            ]}
            rows={exportRows}
          />
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900">
          {[
            {id: 'current', label: 'Current Stock', icon: Boxes},
            {
              id: 'receiveQueue',
              label: `Stock Receive Queue (${queueCounters.pending + queueCounters.verified})`,
              icon: ClipboardCheck,
            },
            {id: 'batches', label: 'Batches & Expiry', icon: Layers},
            {id: 'movements', label: 'Movement History', icon: History},
            {id: 'transfers', label: 'Branch Transfers', icon: ArrowLeftRight},
            {id: 'health', label: 'Stock Health Reports', icon: ShieldAlert},
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as InventoryTab)}
                style={
                  active
                    ? {backgroundColor: 'var(--brand-primary)', color: '#ffffff'}
                    : undefined
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                  active ? 'shadow-xs' : 'text-black dark:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-black dark:text-white absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search raw material, category, SKU, barcode, batch..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <BranchFilterSelect value={branchFilter} onChange={setBranchFilter} />
        </div>
      </div>

      {/* TAB 1: CURRENT STOCK */}
      {tab === 'current' && (
        <>
          <TablePaginationBar
            totalItems={currentPagination.totalItems}
            startRecord={currentPagination.startRecord}
            endRecord={currentPagination.endRecord}
            currentPage={currentPagination.currentPage}
            totalPages={currentPagination.totalPages}
            pageSize={currentPagination.pageSize}
            onPageSizeChange={currentPagination.setPageSize}
            onPageChange={currentPagination.setCurrentPage}
          />
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
                  <th className="py-3.5 px-4">Raw Material</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">SKU</th>
                  {displayedBranchColumns.map((b) => (
                    <th key={b.id} className="py-3.5 px-4 text-right">
                      {b.code}
                    </th>
                  ))}
                  <th className="py-3.5 px-4 text-right">Total Qty</th>
                  <th className="py-3.5 px-4 text-right">Valuation ({currency})</th>
                  <th className="py-3.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm">
                {currentPagination.paginatedItems.map((p) => {
                  const displayQty = getScopedProductQty(p);
                  const val = displayQty * p.costPrice;
                  const status =
                    displayQty <= 0
                      ? 'Out of Stock'
                      : displayQty <= p.reorderLevel
                      ? 'Low Stock'
                      : 'Healthy';

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-semibold text-black dark:text-white">
                        {p.name}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        {getCategoryName(p.categoryId)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-black dark:text-white">
                        {p.sku}
                      </td>
                      {displayedBranchColumns.map((b) => (
                        <td
                          key={b.id}
                          className="py-3 px-4 text-right font-mono tabular-nums text-xs text-black dark:text-white"
                        >
                          {p.branchStocks[b.id] ?? 0}
                        </td>
                      ))}
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-bold text-black dark:text-white">
                        {displayQty} {p.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-black dark:text-white">
                        {Math.round(val).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span
                          className={
                            status === 'Out of Stock'
                              ? 'text-red-600 dark:text-red-400'
                              : status === 'Low Stock'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {filteredCurrentProducts.length === 0 && (
                  <tr>
                    <td
                      colSpan={displayedBranchColumns.length + 6}
                      className="py-10 text-center text-xs text-black dark:text-white"
                    >
                      No raw materials match the selected filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 2: STOCK RECEIVE QUEUE (CONTROLLED PURCHASE VERIFICATION) */}
      {tab === 'receiveQueue' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-black dark:text-white">Pending Receipts</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  {queueCounters.pending}
                </p>
              </div>
              <Clock className="w-5 h-5 text-amber-500" />
            </div>
            <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-black dark:text-white">Verified Receipts</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#0787F5]">
                  {queueCounters.verified}
                </p>
              </div>
              <ClipboardCheck className="w-5 h-5 text-[#0787F5]" />
            </div>
            <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-black dark:text-white">Received Stock</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {queueCounters.received}
                </p>
              </div>
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            </div>
            <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-black dark:text-white">Rejected Receipts</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
                  {queueCounters.rejected}
                </p>
              </div>
              <XCircle className="w-5 h-5 text-red-500" />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              aria-label="Filter stock receive queue"
              value={queueFilter}
              onChange={(e) => setQueueFilter(e.target.value as QueueStatusFilter)}
              className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white font-medium"
            >
              <option value="QUEUE">Active Queue (Pending / Verified / Rejected)</option>
              <option value="PENDING_VERIFICATION">Pending Verification Only</option>
              <option value="VERIFIED">Verified (Awaiting Receipt Confirm)</option>
              <option value="RECEIVED">Received (Completed)</option>
              <option value="REJECTED">Rejected Only</option>
              <option value="ALL">All Submitted Purchases</option>
            </select>

            <TablePaginationBar
              totalItems={queuePagination.totalItems}
              startRecord={queuePagination.startRecord}
              endRecord={queuePagination.endRecord}
              currentPage={queuePagination.currentPage}
              totalPages={queuePagination.totalPages}
              pageSize={queuePagination.pageSize}
              onPageSizeChange={queuePagination.setPageSize}
              onPageChange={queuePagination.setCurrentPage}
            />
          </div>

          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
                  <th className="py-3.5 px-4">GRN #</th>
                  <th className="py-3.5 px-4">Items & Qty / Unit</th>
                  <th className="py-3.5 px-4">Warehouse / Branch</th>
                  <th className="py-3.5 px-4">Supplier</th>
                  <th className="py-3.5 px-4">Purchase Date</th>
                  <th className="py-3.5 px-4">Recorded By</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Verification Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm">
                {queuePagination.paginatedItems.map((pur) => {
                  const status = pur.status || 'RECEIVED';
                  const meta = QUEUE_STATUS_META[status] || QUEUE_STATUS_META.RECEIVED;
                  const br = allBranches.find((b) => b.id === pur.branchId);
                  return (
                    <tr key={pur.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-black dark:text-white">
                        <div>{pur.grnNumber}</div>
                        <div className="text-[11px] font-normal">
                          {pur.totalAmount.toLocaleString()} {currency}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        <div className="space-y-0.5">
                          {pur.items.slice(0, 3).map((it, i) => {
                            const prod = products.find((p) => p.id === it.productId);
                            const catName =
                              it.categoryName ||
                              categories.find((c) => c.id === (it.categoryId || prod?.categoryId))?.name;
                            const matName = it.materialName || prod?.name || it.productId || 'Material';
                            const matUnit = it.unit || prod?.unit || '';
                            return (
                              <div key={i} className="font-mono text-[11px]">
                                <span className="font-sans font-semibold">{matName}</span>
                                {catName ? (
                                  <span className="font-sans opacity-75"> ({catName})</span>
                                ) : null}
                                : {it.quantity} {matUnit}
                              </div>
                            );
                          })}
                          {pur.items.length > 3 && (
                            <div className="text-[11px] opacity-75">
                              +{pur.items.length - 3} more item(s)
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        {br?.name || pur.branchId}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-black dark:text-white">
                        <div>{pur.supplierName}</div>
                        {status === 'REJECTED' && pur.rejectionReason && (
                          <div className="text-[11px] text-red-600 dark:text-red-400">
                            Reason: {pur.rejectionReason}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-black dark:text-white whitespace-nowrap">
                        {new Date(pur.purchaseDate || pur.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        <div>{pur.createdBy}</div>
                        {pur.verifiedBy && (
                          <div className="text-[11px] opacity-80">Verified: {pur.verifiedBy}</div>
                        )}
                        {pur.confirmedBy && (
                          <div className="text-[11px] opacity-80">Confirmed: {pur.confirmedBy}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${meta.cls}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectingPurchase(pur)}
                            className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Inspect receipt items"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {canVerifyOrConfirm && status === 'PENDING_VERIFICATION' && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleVerifyPurchase(pur)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-[#0787F5] text-[#0787F5] hover:bg-[#0787F5]/10 disabled:opacity-50"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Verify
                            </button>
                          )}

                          {canVerifyOrConfirm &&
                            (status === 'PENDING_VERIFICATION' || status === 'VERIFIED') && (
                              <>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleConfirmReceipt(pur)}
                                  style={{backgroundColor: 'var(--brand-btn)'}}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                                >
                                  <PackageCheck className="w-3.5 h-3.5" />
                                  Confirm Receipt
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => {
                                    setRejectingPurchase(pur);
                                    setRejectionReason('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-red-300 text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/40 disabled:opacity-50"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Reject
                                </button>
                              </>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredQueuePurchases.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-xs text-black dark:text-white">
                      No purchase receipts match the selected queue filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: BATCHES & EXPIRY */}
      {tab === 'batches' && (
        <>
          <TablePaginationBar
            totalItems={batchesPagination.totalItems}
            startRecord={batchesPagination.startRecord}
            endRecord={batchesPagination.endRecord}
            currentPage={batchesPagination.currentPage}
            totalPages={batchesPagination.totalPages}
            pageSize={batchesPagination.pageSize}
            onPageSizeChange={batchesPagination.setPageSize}
            onPageChange={batchesPagination.setCurrentPage}
          />
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
                  <th className="py-3.5 px-4">Batch #</th>
                  <th className="py-3.5 px-4">Raw Material</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">Branch</th>
                  <th className="py-3.5 px-4 text-right">Qty</th>
                  <th className="py-3.5 px-4">Received</th>
                  <th className="py-3.5 px-4">Expiry Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm">
                {batchesPagination.paginatedItems.map((b) => {
                  const prod = rawMaterialById.get(b.productId);
                  const br = allBranches.find((x) => x.id === b.branchId);
                  const daysLeft = b.expiryDate
                    ? Math.ceil((new Date(b.expiryDate).getTime() - Date.now()) / 86400000)
                    : null;
                  return (
                    <tr key={b.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-black dark:text-white">
                        {b.batchNumber}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-black dark:text-white">
                        {prod?.name || b.productId}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        {getCategoryName(prod?.categoryId)}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        {br?.name || b.branchId}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-black dark:text-white">
                        {b.quantity} {prod?.unit}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-black dark:text-white">
                        {new Date(b.receivedAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono">
                        {b.expiryDate ? (
                          <span
                            className={
                              daysLeft !== null && daysLeft <= 0
                                ? 'text-red-600 font-semibold'
                                : daysLeft !== null && daysLeft <= nearExpiryDays
                                ? 'text-amber-600 font-semibold'
                                : 'text-black dark:text-white'
                            }
                          >
                            {b.expiryDate} (
                            {daysLeft !== null && daysLeft <= 0 ? 'Expired' : `${daysLeft}d left`})
                          </span>
                        ) : (
                          <span className="text-black dark:text-white">Non-expiring</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredBatches.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-black dark:text-white">
                      No raw material batches recorded for this branch.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 4: STOCK MOVEMENT HISTORY */}
      {tab === 'movements' && (
        <>
          <TablePaginationBar
            totalItems={movementsPagination.totalItems}
            startRecord={movementsPagination.startRecord}
            endRecord={movementsPagination.endRecord}
            currentPage={movementsPagination.currentPage}
            totalPages={movementsPagination.totalPages}
            pageSize={movementsPagination.pageSize}
            onPageSizeChange={movementsPagination.setPageSize}
            onPageChange={movementsPagination.setCurrentPage}
          />
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
                  <th className="py-3.5 px-4">Timestamp</th>
                  <th className="py-3.5 px-4">Type</th>
                  <th className="py-3.5 px-4">Raw Material</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">Branch</th>
                  <th className="py-3.5 px-4 text-right">Delta</th>
                  <th className="py-3.5 px-4 text-right">Balance</th>
                  <th className="py-3.5 px-4">Reference / Reason</th>
                  <th className="py-3.5 px-4">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm">
                {movementsPagination.paginatedItems.map((m) => {
                  const prod = rawMaterialById.get(m.productId);
                  const br = allBranches.find((b) => b.id === m.branchId);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 text-xs font-mono text-black dark:text-white whitespace-nowrap">
                        {new Date(m.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-black dark:text-white">
                        {m.type}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-black dark:text-white">
                        {prod?.name || m.productId}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        {getCategoryName(prod?.categoryId)}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        {br?.code || m.branchId}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums text-xs font-bold ${
                          m.quantity >= 0 ? 'text-emerald-600' : 'text-red-600'
                        }`}
                      >
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity} {prod?.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-black dark:text-white">
                        {m.balanceAfter}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        <span className="font-mono">{m.reference}</span> · {m.reason}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">{m.actorName}</td>
                    </tr>
                  );
                })}
                {filteredMovements.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-xs text-black dark:text-white">
                      No raw material movements match the selected filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 5: TRANSFERS */}
      {tab === 'transfers' && (
        <>
          <TablePaginationBar
            totalItems={transfersPagination.totalItems}
            startRecord={transfersPagination.startRecord}
            endRecord={transfersPagination.endRecord}
            currentPage={transfersPagination.currentPage}
            totalPages={transfersPagination.totalPages}
            pageSize={transfersPagination.pageSize}
            onPageSizeChange={transfersPagination.setPageSize}
            onPageChange={transfersPagination.setCurrentPage}
          />
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
                  <th className="py-3.5 px-4">Transfer Code</th>
                  <th className="py-3.5 px-4">Raw Material</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">From Branch</th>
                  <th className="py-3.5 px-4">To Branch</th>
                  <th className="py-3.5 px-4 text-right">Quantity</th>
                  <th className="py-3.5 px-4">Notes</th>
                  <th className="py-3.5 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm">
                {transfersPagination.paginatedItems.map((t) => {
                  const prod = rawMaterialById.get(t.productId);
                  const fromB = allBranches.find((b) => b.id === t.fromBranchId);
                  const toB = allBranches.find((b) => b.id === t.toBranchId);
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-black dark:text-white">
                        {t.transferCode}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-black dark:text-white">
                        {prod?.name || t.productId}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        {getCategoryName(prod?.categoryId)}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        {fromB?.name || t.fromBranchId}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        {toB?.name || t.toBranchId}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-bold text-black dark:text-white">
                        {t.quantity} {prod?.unit}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-white">
                        {t.notes || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-black dark:text-white">
                        {new Date(t.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  );
                })}
                {filteredTransfers.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-xs text-black dark:text-white">
                      No branch transfers found for this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 6: STOCK HEALTH REPORTS */}
      {tab === 'health' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1 p-1 rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 w-fit">
              {[
                {id: 'low', label: `Low Stock (${healthLists.low.length})`},
                {id: 'dead', label: `Dead Stock (${healthLists.dead.length})`},
                {id: 'fast', label: `Fast Moving (${healthLists.fast.length})`},
                {id: 'slow', label: `Slow Moving (${healthLists.slow.length})`},
                {id: 'expired', label: `Expired / Near Expiry (${healthLists.expired.length})`},
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setHealthTab(s.id as HealthSubTab)}
                  style={
                    healthTab === s.id
                      ? {backgroundColor: 'var(--brand-primary)', color: '#ffffff'}
                      : undefined
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                    healthTab === s.id ? 'shadow-xs' : 'text-black dark:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {healthTab === 'expired' ? (
              <TablePaginationBar
                totalItems={healthExpiredPagination.totalItems}
                startRecord={healthExpiredPagination.startRecord}
                endRecord={healthExpiredPagination.endRecord}
                currentPage={healthExpiredPagination.currentPage}
                totalPages={healthExpiredPagination.totalPages}
                pageSize={healthExpiredPagination.pageSize}
                onPageSizeChange={healthExpiredPagination.setPageSize}
                onPageChange={healthExpiredPagination.setCurrentPage}
              />
            ) : (
              <TablePaginationBar
                totalItems={healthProductPagination.totalItems}
                startRecord={healthProductPagination.startRecord}
                endRecord={healthProductPagination.endRecord}
                currentPage={healthProductPagination.currentPage}
                totalPages={healthProductPagination.totalPages}
                pageSize={healthProductPagination.pageSize}
                onPageSizeChange={healthProductPagination.setPageSize}
                onPageChange={healthProductPagination.setCurrentPage}
              />
            )}
          </div>

          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
            {healthTab === 'expired' ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
                    <th className="py-3 px-4">Batch</th>
                    <th className="py-3 px-4">Raw Material</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Branch</th>
                    <th className="py-3 px-4 text-right">Qty</th>
                    <th className="py-3 px-4">Expiry Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm text-black dark:text-white">
                  {healthExpiredPagination.paginatedItems.map((b) => {
                    const p = rawMaterialById.get(b.productId);
                    const br = allBranches.find((x) => x.id === b.branchId);
                    return (
                      <tr key={b.id}>
                        <td className="py-3 px-4 font-mono text-xs">{b.batchNumber}</td>
                        <td className="py-3 px-4 text-xs font-semibold">{p?.name}</td>
                        <td className="py-3 px-4 text-xs">{getCategoryName(p?.categoryId)}</td>
                        <td className="py-3 px-4 text-xs">{br?.name || b.branchId}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                          {b.quantity} {p?.unit}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-amber-600 font-semibold">
                          {b.expiryDate}
                        </td>
                      </tr>
                    );
                  })}
                  {activeHealthExpired.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-xs">
                        No expiring or expired raw material batches in this branch scope.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
                    <th className="py-3 px-4">Raw Material</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">SKU</th>
                    <th className="py-3 px-4 text-right">Branch Stock Qty</th>
                    <th className="py-3 px-4 text-right">Reorder Level</th>
                    <th className="py-3 px-4 text-right">Used / Outflow Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm text-black dark:text-white">
                  {healthProductPagination.paginatedItems.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4 text-xs font-semibold">{p.name}</td>
                      <td className="py-3 px-4 text-xs">{getCategoryName(p.categoryId)}</td>
                      <td className="py-3 px-4 font-mono text-xs">{p.sku}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-bold">
                        {getScopedProductQty(p)} {p.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        {p.reorderLevel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        {healthLists.consumedCounts.get(p.id) || 0} {p.unit}
                      </td>
                    </tr>
                  ))}
                  {activeHealthProducts.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-xs">
                        No raw materials match this stock health category.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Inspect Purchase Receipt Modal */}
      <Modal
        open={Boolean(inspectingPurchase)}
        onClose={() => setInspectingPurchase(null)}
        title={`Inspect Stock Receipt — ${inspectingPurchase?.grnNumber}`}
        subtitle={
          inspectingPurchase
            ? `Supplier: ${inspectingPurchase.supplierName} · Branch: ${
                allBranches.find((b) => b.id === inspectingPurchase.branchId)?.name ||
                inspectingPurchase.branchId
              }`
            : undefined
        }
        size="md"
      >
        {inspectingPurchase && (() => {
          const status = inspectingPurchase.status || 'RECEIVED';
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs text-black dark:text-white rounded-xl border border-[var(--brand-primary)] p-3">
                <div>
                  <p>
                    Recorded By: <strong>{inspectingPurchase.createdBy}</strong>
                  </p>
                  <p>
                    Purchase Date:{' '}
                    <span className="font-mono">
                      {new Date(
                        inspectingPurchase.purchaseDate || inspectingPurchase.createdAt
                      ).toLocaleDateString()}
                    </span>
                  </p>
                </div>
                <div className="text-right">
                  <p>
                    Status: <strong>{QUEUE_STATUS_META[status].label}</strong>
                  </p>
                  {inspectingPurchase.verifiedBy && (
                    <p>Verified By: {inspectingPurchase.verifiedBy}</p>
                  )}
                  {inspectingPurchase.confirmedBy && (
                    <p>Confirmed By: {inspectingPurchase.confirmedBy}</p>
                  )}
                </div>
              </div>

              {status === 'REJECTED' && inspectingPurchase.rejectionReason && (
                <div className="rounded-xl border border-red-300 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30 p-3 text-xs text-red-900 dark:text-red-200">
                  <strong>Rejection Reason:</strong> {inspectingPurchase.rejectionReason}
                </div>
              )}

              <div className="border border-[var(--brand-primary)] rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="border-b border-[var(--brand-primary)]/30 text-black dark:text-white">
                    <tr>
                      <th className="py-2 px-3 text-left">Material &amp; Category</th>
                      <th className="py-2 px-3 text-right">Qty &amp; Unit</th>
                      <th className="py-2 px-3 text-right">Unit Cost</th>
                      <th className="py-2 px-3 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--brand-primary)]/20 text-black dark:text-white">
                    {inspectingPurchase.items.map((item, idx) => {
                      const prod = products.find((p) => p.id === item.productId);
                      const matName = item.materialName || prod?.name || item.productId || 'Material';
                      const matUnit = item.unit || prod?.unit || '';
                      const catName =
                        item.categoryName ||
                        categories.find((c) => c.id === (item.categoryId || prod?.categoryId))?.name;
                      const sku = item.sku || prod?.sku;
                      return (
                        <tr key={idx}>
                          <td className="py-2 px-3">
                            <div className="font-medium">{matName}</div>
                            <div className="text-[11px] opacity-75">
                              {catName || 'Raw Materials'}
                              {sku ? ` · ${sku}` : ''}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {item.quantity} {matUnit}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {item.unitCost.toLocaleString()} {currency}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                            {(item.quantity * item.unitCost).toLocaleString()} {currency}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <p className="text-sm font-bold font-mono text-black dark:text-white">
                  Total: {inspectingPurchase.totalAmount.toLocaleString()} {currency}
                </p>
                {canVerifyOrConfirm &&
                  (status === 'PENDING_VERIFICATION' || status === 'VERIFIED') && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setRejectingPurchase(inspectingPurchase);
                          setRejectionReason('');
                        }}
                        className="px-3 py-2 text-xs font-semibold rounded-xl border border-red-300 text-red-600 dark:border-red-800 dark:text-red-400"
                      >
                        Reject
                      </button>
                      {status === 'PENDING_VERIFICATION' && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleVerifyPurchase(inspectingPurchase)}
                          className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#0787F5] text-[#0787F5]"
                        >
                          Verify Details
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleConfirmReceipt(inspectingPurchase)}
                        style={{backgroundColor: 'var(--brand-btn)'}}
                        className="px-4 py-2 text-xs font-semibold rounded-xl text-white"
                      >
                        Confirm Receipt & Post Stock
                      </button>
                    </div>
                  )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Reject Purchase Receipt Modal */}
      <Modal
        open={Boolean(rejectingPurchase)}
        onClose={() => setRejectingPurchase(null)}
        title={`Reject Stock Receipt — ${rejectingPurchase?.grnNumber}`}
        subtitle="Provide a clear reason (e.g. quantity mismatch, damaged goods, wrong branch). Stock will NOT be added."
        size="sm"
      >
        <form onSubmit={handleRejectPurchaseSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Mandatory Rejection Reason
            </label>
            <textarea
              rows={3}
              required
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Explain why the physical receipt was rejected..."
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRejectingPurchase(null)}
              className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
            >
              {saving ? 'Rejecting...' : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Receive Stock (GRN) Modal */}
      <Modal
        open={receiveOpen}
        onClose={() => setReceiveOpen(false)}
        title="Receive Stock (GRN / Supplier Intake)"
        subtitle="Record incoming raw material inventory with batch and expiry tracking."
        size="md"
      >
        <form onSubmit={handleReceive} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Receiving Type
              </label>
              <select
                value={receiveType}
                onChange={(e) => setReceiveType(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                <option value="GRN_RECEIVE">GRN (Goods Receiving Note)</option>
                <option value="PURCHASE_RECEIVE">Purchase Receiving</option>
                <option value="SUPPLIER_RECEIVE">Supplier Receiving</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Reference / GRN #
              </label>
              <input
                type="text"
                required
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Raw Material
              </label>
              <select
                value={productId}
                onChange={(e) => {
                  setProductId(e.target.value);
                  const found = rawMaterialById.get(e.target.value);
                  if (found) setUnitCost(String(found.costPrice));
                }}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                {rawMaterials.length === 0 ? (
                  <option value="">No raw materials registered</option>
                ) : (
                  rawMaterials.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {getCategoryName(p.categoryId)} ({p.unit})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Destination Branch
              </label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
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
                Quantity Received
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Unit Cost ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Batch Number
              </label>
              <input
                type="text"
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Expiry Date (Optional)
              </label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Notes
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Supplier delivery remarks"
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReceiveOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !productId || rawMaterials.length === 0}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-5 py-2 text-sm font-semibold rounded-xl text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Confirm GRN Intake'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Out / Adjustment Modal */}
      <Modal
        open={outOpen}
        onClose={() => setOutOpen(false)}
        title="Stock Out / Adjustment"
        subtitle="Record internal consumption, damaged raw materials, expired write-offs, or inventory adjustments."
        size="md"
      >
        <form onSubmit={handleStockOut} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Outflow Reason Type
              </label>
              <select
                value={outType}
                onChange={(e) => setOutType(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                <option value="INTERNAL_CONSUMPTION">Internal Consumption</option>
                <option value="DAMAGE">Damage</option>
                <option value="EXPIRED">Expired Raw Material</option>
                <option value="ADJUSTMENT">Inventory Adjustment</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Reference
              </label>
              <input
                type="text"
                required
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Raw Material
              </label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                {stockOutProducts.length === 0 ? (
                  <option value="">No raw materials currently available in this branch</option>
                ) : (
                  stockOutProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {getCategoryName(p.categoryId)} (
                      {p.branchStocks?.[branchId] ?? 0} {p.unit} in branch)
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Branch
              </label>
              <select
                value={branchId}
                onChange={(e) => {
                  const nextBr = e.target.value;
                  setBranchId(nextBr);
                  const nextProds = rawMaterials.filter(
                    (p) => (p.branchStocks?.[nextBr] ?? 0) > 0
                  );
                  if (!nextProds.some((p) => p.id === productId)) {
                    setProductId(nextProds[0]?.id || '');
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
                Quantity Deducted
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Explanation / Reason
            </label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why raw material stock is being removed"
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOutOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !productId || stockOutProducts.length === 0}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-5 py-2 text-sm font-semibold rounded-xl text-white disabled:opacity-50"
            >
              {saving ? 'Recording...' : 'Confirm Stock Out'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Branch Stock Transfer Modal */}
      <Modal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Stock Transfer Between Stores"
        subtitle="Move currently available raw materials securely between Guansa Ma'ed branches."
        size="md"
      >
        <form onSubmit={handleTransfer} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                From Branch
              </label>
              <select
                value={fromBranchId}
                onChange={(e) => {
                  const nextFrom = e.target.value;
                  setFromBranchId(nextFrom);
                  const nextProds = rawMaterials.filter(
                    (p) => (p.branchStocks?.[nextFrom] ?? 0) > 0
                  );
                  if (!nextProds.some((p) => p.id === productId)) {
                    setProductId(nextProds[0]?.id || '');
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
                To Branch
              </label>
              <select
                value={toBranchId}
                onChange={(e) => setToBranchId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                {allBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Raw Material / Transfer Item
              </label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                {transferSourceProducts.length === 0 ? (
                  <option value="">No raw materials currently available in source branch</option>
                ) : (
                  transferSourceProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {getCategoryName(p.categoryId)} (Avail:{' '}
                      {p.branchStocks[fromBranchId] ?? 0} {p.unit})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Quantity to Transfer
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Transfer Notes
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Weekly café replenishment"
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTransferOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !productId || transferSourceProducts.length === 0}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-5 py-2 text-sm font-semibold rounded-xl text-white disabled:opacity-50"
            >
              {saving ? 'Transferring...' : 'Execute Transfer'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
