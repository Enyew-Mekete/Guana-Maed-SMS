import React, {useEffect, useMemo, useState} from 'react';
import {createPortal, flushSync} from 'react-dom';
import {
  Barcode,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit2,
  Eye,
  FileUp,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, getErrorMessage} from '../lib/api.ts';
import {
  normalizeBarcode,
  normalizeSku,
  suggestNextUniqueBarcode,
  suggestNextUniqueSku,
} from '../lib/productCodeUtils.ts';
import type {Purchase, PurchaseItem, PurchaseStatus} from '../types/index.ts';
import {
  BranchFilterSelect,
  useBranchFilter,
} from '../components/ui/BranchFilterSelect.tsx';
import {ExportToolbar} from '../components/ui/ExportToolbar.tsx';
import {Modal} from '../components/ui/Modal.tsx';
import {
  TablePaginationBar,
  useTablePagination,
} from '../components/ui/TablePagination.tsx';

type StatusTab = 'ALL' | 'PENDING_RECEIPTS' | PurchaseStatus;

const UNIT_OPTIONS = [
  'KG',
  'Gram',
  'Liter',
  'ML',
  'Cup',
  'Piece',
  'Bottle',
  'Box',
  'Pack',
  'Crate',
];

const STATUS_BADGE: Record<
  PurchaseStatus,
  {label: string; cls: string}
> = {
  DRAFT: {
    label: 'Draft',
    cls: 'text-slate-700 dark:text-slate-300',
  },
  PENDING_VERIFICATION: {
    label: 'Pending Verification',
    cls: 'text-amber-700 dark:text-amber-400',
  },
  VERIFIED: {
    label: 'Verified (Ready)',
    cls: 'text-[#0787F5] dark:text-sky-400',
  },
  RECEIVED: {
    label: 'Received (In Stock)',
    cls: 'text-emerald-700 dark:text-emerald-400',
  },
  REJECTED: {
    label: 'Rejected',
    cls: 'text-red-700 dark:text-red-400',
  },
};

export const PurchasesPage: React.FC = () => {
  const {user, data, isOnline, can, refreshData, queueOfflineAction} = useAuth();
  const {toast, confirm} = useToast();
  const {
    branchFilter,
    setBranchFilter,
    allowedBranches,
    hasAllBranches,
    effectiveAllowedBranchIds,
  } = useBranchFilter();

  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Purchase | null>(null);
  const [viewing, setViewing] = useState<Purchase | null>(null);
  const [printingPurchase, setPrintingPurchase] = useState<Purchase | null>(null);
  const [saving, setSaving] = useState(false);

  const [supplierName, setSupplierName] = useState('');
  const [branchId, setBranchId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [notes, setNotes] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState('');
  const [items, setItems] = useState<PurchaseItem[]>([]);

  const purchases = data?.purchases || [];
  const products = data?.products || [];
  const categories = data?.categories || [];
  const branches = data?.branches || [];
  const company = data?.config?.company;
  const currency = company?.currency || 'ETB';
  const defaultReorderLevel = data?.config?.notifications?.defaultReorderLevel ?? 10;

  const rawMaterialCategories = useMemo(() => {
    const rawCats = categories.filter((c) => c.categoryType === 'RAW_MATERIAL');
    return rawCats.length > 0 ? rawCats : categories;
  }, [categories]);

  useEffect(() => {
    const onAfterPrint = () => {
      document.body.removeAttribute('data-print-mode');
      setPrintingPurchase(null);
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('afterprint', onAfterPrint);
      document.body.removeAttribute('data-print-mode');
    };
  }, []);

  const handlePrintSingleGrn = (purchase: Purchase) => {
    flushSync(() => {
      setPrintingPurchase(purchase);
    });
    document.body.setAttribute('data-print-mode', 'single-grn');
    window.print();
    window.setTimeout(() => {
      document.body.removeAttribute('data-print-mode');
      setPrintingPurchase(null);
    }, 1000);
  };

  const resolveItemDisplay = (item: PurchaseItem) => {
    const prod = item.productId
      ? products.find((x) => x.id === item.productId)
      : undefined;
    const catId = item.categoryId || prod?.categoryId || '';
    const cat = categories.find((c) => c.id === catId);
    return {
      name: item.materialName || prod?.name || item.productId || 'Purchased Material',
      categoryName: item.categoryName || cat?.name || 'Raw Material',
      unit: item.unit || prod?.unit || 'KG',
      sku: item.sku || prod?.sku || '',
      barcode: item.barcode || prod?.barcode || '',
      variant: item.variant || prod?.variant || '',
    };
  };

  const buildVirtualCatalogWithDraftLines = (existingRows: PurchaseItem[], skipIdx?: number) => {
    const synthetic = existingRows
      .filter((_, idx) => idx !== skipIdx)
      .map((row, idx) => ({
        ...products[0],
        id: `draft-row-${idx}`,
        sku: normalizeSku(row.sku || ''),
        barcode: normalizeBarcode(row.barcode || ''),
      }));
    return [...products, ...synthetic];
  };

  const createBlankPurchaseLine = (existingRows: PurchaseItem[] = []): PurchaseItem => {
    const defaultCat =
      rawMaterialCategories.find((c) => c.name.toLowerCase().includes('raw')) ||
      rawMaterialCategories[0];
    const virtualCatalog = buildVirtualCatalogWithDraftLines(existingRows);
    const nextSku = suggestNextUniqueSku(virtualCatalog);
    const nextBarcode = suggestNextUniqueBarcode(virtualCatalog);
    return {
      productId: '',
      materialName: '',
      categoryId: defaultCat?.id || 'cat-raw',
      categoryName: defaultCat?.name || 'Raw Materials',
      sku: nextSku,
      barcode: nextBarcode,
      unit: 'KG',
      variant: '',
      reorderLevel: defaultReorderLevel,
      trackExpiry: false,
      quantity: 10,
      unitCost: 0,
      batchNumber: `BCH-${Date.now().toString().slice(-5)}-${existingRows.length + 1}`,
      expiryDate: '',
    };
  };

  const branchScoped = useMemo(() => {
    if (branchFilter !== 'ALL') {
      return purchases.filter((p) => p.branchId === branchFilter);
    }
    if (hasAllBranches) return purchases;
    return purchases.filter((p) => effectiveAllowedBranchIds.has(p.branchId));
  }, [purchases, branchFilter, hasAllBranches, effectiveAllowedBranchIds]);

  const counters = useMemo(() => {
    return {
      pending: branchScoped.filter((p) => (p.status || 'RECEIVED') === 'PENDING_VERIFICATION').length,
      verified: branchScoped.filter((p) => p.status === 'VERIFIED').length,
      received: branchScoped.filter((p) => (p.status || 'RECEIVED') === 'RECEIVED').length,
      rejected: branchScoped.filter((p) => p.status === 'REJECTED').length,
    };
  }, [branchScoped]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return branchScoped.filter((p) => {
      const status = p.status || 'RECEIVED';
      if (statusTab === 'PENDING_RECEIPTS') {
        if (status !== 'PENDING_VERIFICATION' && status !== 'VERIFIED') return false;
      } else if (statusTab !== 'ALL' && status !== statusTab) {
        return false;
      }
      if (!q) return true;
      const itemMatch = p.items.some((it) => {
        const info = resolveItemDisplay(it);
        return (
          info.name.toLowerCase().includes(q) ||
          info.categoryName.toLowerCase().includes(q) ||
          info.sku.toLowerCase().includes(q) ||
          info.barcode.toLowerCase().includes(q)
        );
      });
      return (
        p.grnNumber.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q) ||
        itemMatch
      );
    });
  }, [branchScoped, search, statusTab, products, categories]);

  const pagination = useTablePagination(filtered);

  const openCreate = () => {
    setEditing(null);
    setSupplierName('');
    const defaultBr =
      (branchFilter !== 'ALL' ? branchFilter : '') ||
      allowedBranches.find((b) => b.id === user?.branchId)?.id ||
      allowedBranches[0]?.id ||
      user?.branchId ||
      'branch-bole';
    setBranchId(defaultBr);
    setPurchaseDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setAttachmentName('');
    setAttachmentDataUrl('');
    setItems([createBlankPurchaseLine([])]);
    setModalOpen(true);
  };

  const openEdit = (p: Purchase) => {
    setEditing(p);
    setSupplierName(p.supplierName);
    setBranchId(p.branchId);
    setPurchaseDate((p.purchaseDate || p.createdAt).slice(0, 10));
    setNotes(p.notes || '');
    setAttachmentName(p.attachmentName || '');
    setAttachmentDataUrl(p.attachmentDataUrl || '');
    setItems(
      p.items.map((item, idx) => {
        const prod = item.productId
          ? products.find((x) => x.id === item.productId)
          : undefined;
        const resolvedCatId =
          item.categoryId || prod?.categoryId || categories[0]?.id || 'cat-raw';
        const resolvedCatName =
          item.categoryName ||
          categories.find((c) => c.id === resolvedCatId)?.name ||
          'Raw Materials';
        return {
          productId: item.productId || '',
          materialName: item.materialName || prod?.name || '',
          categoryId: resolvedCatId,
          categoryName: resolvedCatName,
          sku: item.sku || prod?.sku || '',
          barcode: item.barcode || prod?.barcode || '',
          unit: item.unit || prod?.unit || 'KG',
          variant: item.variant ?? prod?.variant ?? '',
          reorderLevel: item.reorderLevel ?? prod?.reorderLevel ?? defaultReorderLevel,
          trackExpiry: item.trackExpiry ?? prod?.trackExpiry ?? Boolean(item.expiryDate),
          quantity: item.quantity,
          unitCost: item.unitCost,
          batchNumber:
            item.batchNumber || `BCH-${Date.now().toString().slice(-5)}-${idx + 1}`,
          expiryDate: item.expiryDate || '',
        };
      })
    );
    setModalOpen(true);
  };

  const handleAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachmentName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAttachmentDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const updateItemField = (idx: number, patch: Partial<PurchaseItem>) => {
    setItems((prev) =>
      prev.map((row, i) => (i === idx ? {...row, ...patch} : row))
    );
  };

  const submitPurchase = async (asDraft: boolean) => {
    if (!supplierName.trim()) {
      toast('Validation Error', 'Supplier name is required.', 'warning');
      return;
    }
    if (items.length === 0) {
      toast('Validation Error', 'Add at least one purchased material line.', 'warning');
      return;
    }
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (!String(it.materialName || '').trim()) {
        toast(
          'Validation Error',
          `Purchase Material Name is required on line #${i + 1}.`,
          'warning'
        );
        return;
      }
      if (!String(it.categoryId || '').trim()) {
        toast(
          'Validation Error',
          `Category is required for "${it.materialName || `line #${i + 1}`}".`,
          'warning'
        );
        return;
      }
      if (!Number.isFinite(Number(it.quantity)) || Number(it.quantity) <= 0) {
        toast(
          'Validation Error',
          `Quantity must be greater than zero for "${it.materialName}".`,
          'warning'
        );
        return;
      }
      if (!Number.isFinite(Number(it.unitCost)) || Number(it.unitCost) < 0) {
        toast(
          'Validation Error',
          `Cost must be 0 or higher for "${it.materialName}".`,
          'warning'
        );
        return;
      }
    }

    setSaving(true);
    const grnNumber = editing
      ? editing.grnNumber
      : `GRN-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;

    const normalizedItems: PurchaseItem[] = items.map((it) => {
      const cat = categories.find((c) => c.id === it.categoryId);
      return {
        ...it,
        productId: it.productId || undefined,
        materialName: String(it.materialName || '').trim(),
        categoryId: it.categoryId,
        categoryName: cat?.name || it.categoryName || 'Raw Materials',
        sku: normalizeSku(it.sku || ''),
        barcode: normalizeBarcode(it.barcode || ''),
        unit: it.unit || 'KG',
        variant: (it.variant || '').trim(),
        reorderLevel: Number(it.reorderLevel ?? defaultReorderLevel),
        trackExpiry: Boolean(it.trackExpiry || it.expiryDate),
        quantity: Number(it.quantity),
        unitCost: Number(it.unitCost),
        batchNumber: (it.batchNumber || '').trim() || `BCH-${Date.now().toString().slice(-5)}`,
        expiryDate: it.expiryDate || '',
      };
    });

    const payload = {
      grnNumber,
      supplierName: supplierName.trim(),
      branchId,
      items: normalizedItems,
      notes,
      purchaseDate: new Date(purchaseDate).toISOString(),
      asDraft,
      attachmentName: attachmentName || undefined,
      attachmentDataUrl: attachmentDataUrl || undefined,
    };

    try {
      if (editing) {
        if (!isOnline) {
          toast('Offline Mode', 'Editing existing purchase records requires an active connection.', 'warning');
          return;
        }
        await api.put(`/purchases/${editing.id}`, payload);
        toast(
          'Purchase Updated',
          editing.status === 'RECEIVED'
            ? `${editing.grnNumber} updated and branch stock / recipe costs synchronized.`
            : `${editing.grnNumber} updated (awaiting Inventory Officer verification before stock update).`,
          'success'
        );
        setModalOpen(false);
        await refreshData();
        return;
      }

      if (!isOnline) {
        const total = normalizedItems.reduce((s, i) => s + i.quantity * i.unitCost, 0);
        queueOfflineAction('CREATE_PURCHASE', payload, (prev) => ({
          ...prev,
          purchases: [
            {
              id: `pur-off-${Date.now()}`,
              grnNumber,
              supplierName: supplierName.trim(),
              branchId,
              items: normalizedItems,
              totalAmount: total,
              status: asDraft ? 'DRAFT' : 'PENDING_VERIFICATION',
              purchaseDate: payload.purchaseDate,
              notes,
              createdBy: `${prev.user.fullName} (Offline)`,
              createdAt: new Date().toISOString(),
              deletedAt: null,
            },
            ...prev.purchases,
          ],
        }));
        toast('Purchase Queued Offline', `${grnNumber} will sync when connected.`, 'warning');
        setModalOpen(false);
        return;
      }

      await api.post('/purchases', payload);
      toast(
        asDraft ? 'Draft Saved' : 'Submitted for Inventory Verification',
        asDraft
          ? `${grnNumber} saved as Draft. Inventory stock unchanged.`
          : `${grnNumber} submitted to Inventory > Stock Receive Queue. Material enters Catalog & Stock once confirmed.`,
        'success'
      );
      setModalOpen(false);
      await refreshData();
    } catch (err) {
      toast('Purchase Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitDraft = async (p: Purchase) => {
    try {
      await api.put(`/purchases/${p.id}/submit`);
      toast(
        'Submitted to Inventory Queue',
        `${p.grnNumber} moved to Pending Verification in Inventory > Stock Receive Queue.`,
        'success'
      );
      await refreshData();
    } catch (err) {
      toast('Submit Failed', getErrorMessage(err), 'error');
    }
  };

  const handleSoftDelete = async (p: Purchase) => {
    const ok = await confirm({
      title: 'Confirm Delete Purchase Record',
      message:
        (p.status || 'RECEIVED') === 'RECEIVED'
          ? `Are you sure you want to delete received purchase ${p.grnNumber} from ${p.supplierName}? Confirmed stock quantities from this GRN will be reversed.`
          : `Are you sure you want to delete purchase ${p.grnNumber} from ${p.supplierName}?`,
      confirmLabel: 'Confirm Delete',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/purchases/${p.id}`);
      toast('Purchase Deleted', `${p.grnNumber} archived.`, 'success');
      await refreshData();
    } catch (err) {
      toast('Delete Failed', getErrorMessage(err), 'error');
    }
  };

  const modalTotal = items.reduce(
    (s, i) => s + (Number(i.quantity) || 0) * (Number(i.unitCost) || 0),
    0
  );

  const exportRows = filtered.map((p) => {
    const lineInfos = p.items.map((it) => resolveItemDisplay(it));
    const totalQty = p.items.reduce((s, it) => s + Number(it.quantity || 0), 0);
    return {
      grnNumber: p.grnNumber,
      materialNames: lineInfos.map((i) => i.name).join(', '),
      categories: Array.from(new Set(lineInfos.map((i) => i.categoryName))).join(', '),
      supplierName: p.supplierName,
      branch: branches.find((b) => b.id === p.branchId)?.name || p.branchId,
      status: STATUS_BADGE[p.status || 'RECEIVED'].label,
      totalQty,
      totalAmount: p.totalAmount,
      createdBy: p.createdBy,
      date: new Date(p.purchaseDate || p.createdAt).toLocaleDateString(),
    };
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex-1 min-w-[260px]">
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{color: 'var(--brand-primary)'}}
          >
            Purchase & Raw Material Intake
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            Register newly purchased raw materials and items directly by name, category, unit, cost, and quantity. Approved receipts automatically register materials and update branch stock.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {can('purchases', 'create') && (
            <button
              type="button"
              onClick={openCreate}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white hover:opacity-95 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Record Purchase
            </button>
          )}
          <ExportToolbar
            filename="guansa-purchases"
            title="Purchase Summary Report"
            columns={[
              {header: 'Purchase ID', key: 'grnNumber'},
              {header: 'Purchase Material Name', key: 'materialNames'},
              {header: 'Category', key: 'categories'},
              {header: 'Supplier', key: 'supplierName'},
              {header: 'Branch', key: 'branch'},
              {header: 'Status', key: 'status'},
              {header: 'Qty', key: 'totalQty'},
              {header: `Cost Total (${currency})`, key: 'totalAmount'},
              {header: 'Recorded By', key: 'createdBy'},
              {header: 'Date', key: 'date'},
            ]}
            rows={exportRows}
          />
        </div>
      </div>

      {/* Workflow Status Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-black dark:text-white">Pending Receipts</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {counters.pending}
            </p>
          </div>
          <Clock className="w-5 h-5 text-amber-500" />
        </div>
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-black dark:text-white">Verified Receipts</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#0787F5]">
              {counters.verified}
            </p>
          </div>
          <ClipboardCheck className="w-5 h-5 text-[#0787F5]" />
        </div>
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-black dark:text-white">Received Stock</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {counters.received}
            </p>
          </div>
          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
        </div>
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-black dark:text-white">Rejected Receipts</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
              {counters.rejected}
            </p>
          </div>
          <XCircle className="w-5 h-5 text-red-500" />
        </div>
      </div>

      {/* Filters & Status Views */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-black dark:text-white absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Purchase ID, material name, category, supplier..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <BranchFilterSelect value={branchFilter} onChange={setBranchFilter} />
        </div>

        <select
          aria-label="Filter purchases by status"
          value={statusTab}
          onChange={(e) => setStatusTab(e.target.value as StatusTab)}
          className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white font-medium"
        >
          <option value="ALL">Purchase History (All Statuses)</option>
          <option value="PENDING_RECEIPTS">Pending Stock Receipts (Queue)</option>
          <option value="PENDING_VERIFICATION">Pending Verification</option>
          <option value="VERIFIED">Verified</option>
          <option value="RECEIVED">Received (In Stock)</option>
          <option value="REJECTED">Rejected</option>
          <option value="DRAFT">Drafts</option>
        </select>
      </div>

      {/* Pagination Bar above table */}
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

      <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
              <th className="py-3.5 px-4">Purchase ID</th>
              <th className="py-3.5 px-4">Purchase Material Name</th>
              <th className="py-3.5 px-4">Category</th>
              <th className="py-3.5 px-4 text-right">Cost ({currency})</th>
              <th className="py-3.5 px-4 text-right">Qty</th>
              <th className="py-3.5 px-4">Branch &amp; Status</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm">
            {pagination.paginatedItems.map((p) => {
              const br = branches.find((b) => b.id === p.branchId);
              const status = p.status || 'RECEIVED';
              const badge = STATUS_BADGE[status] || STATUS_BADGE.RECEIVED;
              const lineInfos = p.items.map((it) => ({
                item: it,
                info: resolveItemDisplay(it),
              }));
              return (
                <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 align-top">
                  <td className="py-3 px-4 font-mono text-xs text-black dark:text-white whitespace-nowrap">
                    <div className="font-semibold">{p.grnNumber}</div>
                    <div className="text-[11px] opacity-75">
                      {new Date(p.purchaseDate || p.createdAt).toLocaleDateString()} · {p.createdBy}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-black dark:text-white">
                    <div className="space-y-1">
                      {lineInfos.map(({info}, i) => (
                        <div key={i} className="font-semibold">
                          {info.name}
                          {info.sku && (
                            <span className="ml-1.5 font-mono text-[11px] font-normal opacity-75">
                              {info.sku}
                            </span>
                          )}
                        </div>
                      ))}
                      <div className="text-[11px] opacity-75">
                        Supplier: {p.supplierName}
                      </div>
                      {status === 'REJECTED' && p.rejectionReason && (
                        <div className="text-[11px] font-normal text-red-600 dark:text-red-400">
                          Reason: {p.rejectionReason}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-black dark:text-white">
                    <div className="space-y-1">
                      {lineInfos.map(({info}, i) => (
                        <div key={i}>{info.categoryName}</div>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-black dark:text-white whitespace-nowrap">
                    <div className="space-y-1">
                      {lineInfos.map(({item, info}, i) => (
                        <div key={i}>
                          {Number(item.unitCost).toLocaleString()} / {info.unit}
                        </div>
                      ))}
                      <div className="font-bold pt-0.5 border-t border-[var(--brand-primary)]/15">
                        Total: {p.totalAmount.toLocaleString()} {currency}
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-black dark:text-white whitespace-nowrap">
                    <div className="space-y-1">
                      {lineInfos.map(({item, info}, i) => (
                        <div key={i} className="font-semibold">
                          {item.quantity} {info.unit}
                        </div>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-black dark:text-white whitespace-nowrap">
                    <div>{br?.name || p.branchId}</div>
                    <div className={`text-[11px] font-semibold mt-0.5 ${badge.cls}`}>
                      {badge.label}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setViewing(p)}
                        className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="View Purchase Record & GRN"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {(status === 'DRAFT' || status === 'REJECTED') &&
                        can('purchases', 'update') && (
                          <button
                            type="button"
                            onClick={() => void handleSubmitDraft(p)}
                            className="p-1.5 rounded-lg text-[#0787F5] hover:bg-[#0787F5]/10"
                            title="Submit for Inventory Verification"
                          >
                            <Send className="w-4 h-4" />
                          </button>
                        )}
                      {can('purchases', 'update') && (
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit Purchase Record"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      )}
                      {can('purchases', 'delete') && (
                        <button
                          type="button"
                          onClick={() => void handleSoftDelete(p)}
                          className="p-1.5 rounded-lg text-black dark:text-white hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          title="Delete Purchase Record"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-xs text-black dark:text-white">
                  No purchase records match the selected filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Record / Edit Purchase Modal (Inline Add-Product Style Intake — No Product Picker) */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? `Edit Purchase Record — ${editing.grnNumber}`
            : 'Register Purchase Order / Purchased Materials'
        }
        subtitle={
          editing
            ? editing.status === 'RECEIVED'
              ? 'Update purchased material details, cost, or quantities (confirmed warehouse stock & recipe costs update automatically).'
              : 'Modify purchased material lines; stock enters inventory once Inventory Officer confirms receipt.'
            : 'Enter new purchased materials directly (like Add Product). Inventory Officer confirms receipt in Stock Receive Queue to add to Stock.'
        }
        size="lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitPurchase(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Supplier Name *
              </label>
              <input
                type="text"
                required
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="e.g. Wonji Sugar Distribution"
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Receiving Branch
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
                Purchase Date
              </label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-black dark:text-white">
                Purchased Material Intake ({items.length} line{items.length === 1 ? '' : 's'})
              </label>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [...prev, createBlankPurchaseLine(prev)])
                }
                className="text-xs font-semibold hover:underline"
                style={{color: 'var(--brand-primary)'}}
              >
                + Add Material Line
              </button>
            </div>

            {items.map((item, idx) => {
              const lineSubtotal =
                (Number(item.quantity) || 0) * (Number(item.unitCost) || 0);
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-[var(--brand-primary)]/50 bg-slate-50/60 dark:bg-slate-800/40 p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between border-b border-[var(--brand-primary)]/20 pb-2">
                    <span className="text-xs font-bold text-black dark:text-white">
                      Material #{idx + 1}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono tabular-nums font-semibold text-black dark:text-white">
                        Line Subtotal: {lineSubtotal.toLocaleString()} {currency}
                      </span>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1 text-black dark:text-white hover:text-red-600"
                          title="Remove material line"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-black dark:text-white mb-1">
                        Purchase Material Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={item.materialName || ''}
                        onChange={(e) =>
                          updateItemField(idx, {materialName: e.target.value})
                        }
                        placeholder="e.g. Ethiopian Arabica Coffee Beans"
                        className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-black dark:text-white mb-1">
                        Category *
                      </label>
                      <select
                        required
                        value={item.categoryId || ''}
                        onChange={(e) => {
                          const cat = categories.find((c) => c.id === e.target.value);
                          updateItemField(idx, {
                            categoryId: e.target.value,
                            categoryName: cat?.name || '',
                          });
                        }}
                        className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                      >
                        {rawMaterialCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                        {item.categoryId &&
                          !rawMaterialCategories.some((c) => c.id === item.categoryId) && (
                            <option value={item.categoryId}>
                              {item.categoryName ||
                                categories.find((c) => c.id === item.categoryId)?.name ||
                                item.categoryId}
                            </option>
                          )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-black dark:text-white mb-1">
                        Unit of Measure
                      </label>
                      <select
                        value={item.unit || 'KG'}
                        onChange={(e) => updateItemField(idx, {unit: e.target.value})}
                        className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                      >
                        {UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-black dark:text-white mb-1">
                        Cost Price ({currency}) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={item.unitCost}
                        onChange={(e) =>
                          updateItemField(idx, {unitCost: Number(e.target.value)})
                        }
                        className="w-full px-3 py-2 text-xs sm:text-sm font-mono tabular-nums rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-black dark:text-white mb-1">
                        Qty *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={item.quantity}
                        onChange={(e) =>
                          updateItemField(idx, {quantity: Number(e.target.value)})
                        }
                        className="w-full px-3 py-2 text-xs sm:text-sm font-mono tabular-nums rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-black dark:text-white mb-1">
                        Reorder Level
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={item.reorderLevel ?? defaultReorderLevel}
                        onChange={(e) =>
                          updateItemField(idx, {reorderLevel: Number(e.target.value)})
                        }
                        className="w-full px-3 py-2 text-xs sm:text-sm font-mono tabular-nums rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-black dark:text-white mb-1">
                        SKU (Auto-Assigned / Editable)
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={item.sku || ''}
                          onChange={(e) => updateItemField(idx, {sku: e.target.value})}
                          className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const vCatalog = buildVirtualCatalogWithDraftLines(items, idx);
                            updateItemField(idx, {sku: suggestNextUniqueSku(vCatalog)});
                          }}
                          className="px-2.5 py-2 rounded-xl border border-[var(--brand-primary)] text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700"
                          title="Suggest next unique SKU"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-black dark:text-white mb-1">
                        Barcode (Auto-Assigned / Editable)
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={item.barcode || ''}
                          onChange={(e) => updateItemField(idx, {barcode: e.target.value})}
                          className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const vCatalog = buildVirtualCatalogWithDraftLines(items, idx);
                            updateItemField(idx, {
                              barcode: suggestNextUniqueBarcode(vCatalog),
                            });
                          }}
                          className="px-2.5 py-2 rounded-xl border border-[var(--brand-primary)] text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700"
                          title="Suggest next unique barcode"
                        >
                          <Barcode className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-black dark:text-white mb-1">
                        Variant / Specification (Optional)
                      </label>
                      <input
                        type="text"
                        value={item.variant || ''}
                        onChange={(e) => updateItemField(idx, {variant: e.target.value})}
                        placeholder="e.g. Grade A, Fine Granulated"
                        className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end pt-1">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-black dark:text-white cursor-pointer py-2">
                      <input
                        type="checkbox"
                        checked={Boolean(item.trackExpiry || item.expiryDate)}
                        onChange={(e) =>
                          updateItemField(idx, {
                            trackExpiry: e.target.checked,
                            expiryDate: e.target.checked ? item.expiryDate : '',
                          })
                        }
                        className="rounded"
                      />
                      Track Batch &amp; Expiry Date
                    </label>
                    <div>
                      <label className="block text-[11px] font-semibold text-black dark:text-white mb-1">
                        Batch Number
                      </label>
                      <input
                        type="text"
                        value={item.batchNumber || ''}
                        onChange={(e) =>
                          updateItemField(idx, {batchNumber: e.target.value})
                        }
                        className="w-full px-3 py-1.5 text-xs font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-black dark:text-white mb-1">
                        Expiry Date (Optional)
                      </label>
                      <input
                        type="date"
                        value={item.expiryDate || ''}
                        onChange={(e) =>
                          updateItemField(idx, {
                            expiryDate: e.target.value,
                            trackExpiry: Boolean(e.target.value) || item.trackExpiry,
                          })
                        }
                        className="w-full px-3 py-1.5 text-xs rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Attachment / Supplier Invoice
              </label>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--brand-primary)] text-xs text-black dark:text-white cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                <FileUp className="w-4 h-4" />
                <span>{attachmentName || 'Attach Receipt / Document'}</span>
                <input type="file" onChange={handleAttachment} className="hidden" />
              </label>
            </div>
            <div className="text-right">
              <span className="text-xs text-black dark:text-white">Total Purchase Cost</span>
              <p className="text-xl font-bold font-mono tabular-nums text-black dark:text-white">
                {modalTotal.toLocaleString()} {currency}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Delivery vehicle / payment reference"
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white whitespace-nowrap"
            >
              Cancel
            </button>
            {!editing && (
              <button
                type="button"
                disabled={saving || items.length === 0}
                onClick={() => void submitPurchase(true)}
                className="px-4 py-2 text-sm font-medium rounded-xl border border-[var(--brand-primary)] text-black dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                Save as Draft
              </button>
            )}
            <button
              type="submit"
              disabled={saving || items.length === 0}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-5 py-2 text-sm font-semibold rounded-xl text-white disabled:opacity-50 whitespace-nowrap"
            >
              {saving
                ? editing
                  ? 'Saving...'
                  : 'Submitting...'
                : editing
                ? 'Save Purchase Changes'
                : 'Submit (Pending Verification)'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View / Print GRN Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={`Purchase Receipt — ${viewing?.grnNumber}`}
        size="md"
      >
        {viewing && (
          <div className="space-y-4">
            <div className="flex justify-between text-xs text-black dark:text-white">
              <div>
                <p className="font-semibold text-black dark:text-white">
                  Supplier: {viewing.supplierName}
                </p>
                <p>
                  Branch: {branches.find((b) => b.id === viewing.branchId)?.name}
                </p>
                <p>
                  Status:{' '}
                  <strong>{STATUS_BADGE[viewing.status || 'RECEIVED'].label}</strong>
                </p>
              </div>
              <div className="text-right font-mono">
                <p>{new Date(viewing.purchaseDate || viewing.createdAt).toLocaleString()}</p>
                <p>Recorded By: {viewing.createdBy}</p>
                {viewing.verifiedBy && <p>Verified By: {viewing.verifiedBy}</p>}
                {viewing.confirmedBy && <p>Confirmed By: {viewing.confirmedBy}</p>}
              </div>
            </div>
            {viewing.status === 'REJECTED' && viewing.rejectionReason && (
              <div className="rounded-xl border border-red-300 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30 p-3 text-xs text-red-900 dark:text-red-200">
                <strong>Rejected by {viewing.rejectedBy || 'Inventory'}:</strong>{' '}
                {viewing.rejectionReason}
              </div>
            )}
            <div className="border border-[var(--brand-primary)] rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="border-b border-[var(--brand-primary)]/30 bg-white dark:bg-slate-900 text-black dark:text-white">
                  <tr>
                    <th className="py-2 px-3 text-left">Material &amp; Category</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Unit Cost</th>
                    <th className="py-2 px-3 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--brand-primary)]/20 text-black dark:text-white">
                  {viewing.items.map((item, idx) => {
                    const info = resolveItemDisplay(item);
                    return (
                      <tr key={idx}>
                        <td className="py-2 px-3">
                          <div className="font-medium">{info.name}</div>
                          <div className="text-[11px] opacity-75">
                            {info.categoryName}
                            {info.sku ? ` · ${info.sku}` : ''}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {item.quantity} {info.unit}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {item.unitCost.toLocaleString()}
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
            {viewing.attachmentName && (
              <p className="text-xs text-black dark:text-white">
                Attached Document: <strong>{viewing.attachmentName}</strong>
              </p>
            )}
            <div className="flex items-center justify-between pt-2">
              <p className="text-sm font-bold font-mono tabular-nums text-black dark:text-white">
                Total: {viewing.totalAmount.toLocaleString()} {currency}
              </p>
              <button
                type="button"
                onClick={() => handlePrintSingleGrn(viewing)}
                style={{backgroundColor: 'var(--brand-btn)'}}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-xl"
              >
                <Printer className="w-3.5 h-3.5" /> Print GRN
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Isolated Single GRN Print Document */}
      {printingPurchase &&
        createPortal(
          <div className="print-only-doc hidden print:block max-w-2xl mx-auto text-black bg-white p-6 space-y-4">
            <div className="flex items-start justify-between border-b-2 border-[#0787F5] pb-3">
              <div>
                <h1 className="text-xl font-bold text-[#0787F5]">
                  {company?.name || "Guansa Ma'ed"}
                </h1>
                <p className="text-xs text-black">{company?.address || ''}</p>
                <p className="text-xs text-black">
                  Tel: {company?.phone || ''} · TIN: {company?.tin || ''}
                </p>
              </div>
              <div className="text-right font-mono text-xs">
                <p className="text-sm font-bold">GOODS RECEIVING NOTE (GRN)</p>
                <p className="font-semibold">{printingPurchase.grnNumber}</p>
                <p>{new Date(printingPurchase.purchaseDate || printingPurchase.createdAt).toLocaleString()}</p>
                <p>Status: {STATUS_BADGE[printingPurchase.status || 'RECEIVED'].label}</p>
              </div>
            </div>

            <div className="flex justify-between text-xs border-b border-slate-300 pb-3">
              <div>
                <p>
                  <strong>Supplier:</strong> {printingPurchase.supplierName}
                </p>
                <p>
                  <strong>Receiving Branch:</strong>{' '}
                  {branches.find((b) => b.id === printingPurchase.branchId)?.name ||
                    printingPurchase.branchId}
                </p>
              </div>
              <div className="text-right">
                <p>
                  <strong>Recorded By:</strong> {printingPurchase.createdBy}
                </p>
                {printingPurchase.verifiedBy && (
                  <p>
                    <strong>Verified By:</strong> {printingPurchase.verifiedBy}
                  </p>
                )}
                {printingPurchase.confirmedBy && (
                  <p>
                    <strong>Confirmed By:</strong> {printingPurchase.confirmedBy}
                  </p>
                )}
                {printingPurchase.notes && (
                  <p>
                    <strong>Notes:</strong> {printingPurchase.notes}
                  </p>
                )}
              </div>
            </div>

            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300">
                  <th className="py-2 px-3 text-left">Material &amp; Category</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                  <th className="py-2 px-3 text-right">Unit Cost</th>
                  <th className="py-2 px-3 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody>
                {printingPurchase.items.map((item, idx) => {
                  const info = resolveItemDisplay(item);
                  return (
                    <tr key={idx} className="border-b border-slate-200">
                      <td className="py-2 px-3">
                        <div className="font-medium">{info.name}</div>
                        <div className="text-[10px] text-slate-600">
                          {info.categoryName}
                          {info.sku ? ` · ${info.sku}` : ''}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono">
                        {item.quantity} {info.unit}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">
                        {item.unitCost.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold">
                        {(item.quantity * item.unitCost).toLocaleString()} {currency}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="text-right font-mono text-base font-bold pt-2">
              Total Purchase Cost: {printingPurchase.totalAmount.toLocaleString()} {currency}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
