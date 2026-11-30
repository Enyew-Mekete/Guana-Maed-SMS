import React, {useEffect, useMemo, useState} from 'react';
import {createPortal, flushSync} from 'react-dom';
import {Link} from 'react-router-dom';
import {
  ChefHat,
  Edit2,
  Eye,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, getErrorMessage} from '../lib/api.ts';
import {parseExcelOrCsvFile, triggerPrint} from '../lib/exportUtils.ts';
import type {DiscountType, Sale} from '../types/index.ts';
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

type DateRangeMode = 'all' | 'daily' | 'weekly' | 'monthly' | 'custom';
type SalesFilterBy = 'ALL' | 'CATEGORY' | 'DATE' | 'PRODUCT' | 'BRANCH' | 'PAYMENT';

export const SalesPage: React.FC = () => {
  const {
    user,
    data,
    isOnline,
    can,
    canSpecial,
    refreshData,
    queueOfflineAction,
  } = useAuth();
  const {toast, confirm} = useToast();
  const {
    branchFilter,
    setBranchFilter,
    allowedBranches,
    hasAllBranches,
    effectiveAllowedBranchIds,
  } = useBranchFilter();

  const [search, setSearch] = useState('');
  const [filterBy, setFilterBy] = useState<SalesFilterBy>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [productFilter, setProductFilter] = useState('ALL');
  const [paymentFilter, setPaymentFilter] = useState<
    'ALL' | 'CASH' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CARD'
  >('ALL');
  const [rangeMode, setRangeMode] = useState<DateRangeMode>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [viewingSale, setViewingSale] = useState<Sale | null>(null);
  const [printingSale, setPrintingSale] = useState<Sale | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<Array<Record<string, unknown>>>([]);
  const [saving, setSaving] = useState(false);

  // Sale Form
  const [customerName, setCustomerName] = useState('Walk-in Guest');
  const [branchId, setBranchId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<
    'CASH' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CARD'
  >('CASH');
  const [discountType, setDiscountType] = useState<DiscountType>('FIXED');
  const [discountValue, setDiscountValue] = useState('0');
  const [manualOverride, setManualOverride] = useState(false);
  const [saleLines, setSaleLines] = useState<
    Array<{productId: string; quantity: number; unitPrice: number}>
  >([]);

  const sales = data?.sales || [];
  const products = data?.products || [];
  const categories = data?.categories || [];
  const recipes = data?.recipes || [];
  const branches = data?.branches || [];
  const allocations = data?.allocations || [];
  const company = data?.config?.company;
  const currency = company?.currency || 'ETB';

  const productCategories = useMemo(() => {
    const list = categories.filter((c) => c.categoryType !== 'RAW_MATERIAL');
    return list.length > 0 ? list : categories;
  }, [categories]);

  const filterProductsList = useMemo(
    () => products.filter((p) => p.isFinishedGood || Boolean(p.allowDirectSale)),
    [products]
  );

  const getCategoryName = (categoryId?: string) =>
    categories.find((c) => c.id === categoryId)?.name || 'Uncategorized';

  const canSelectSalesPerson =
    canSpecial('viewAllStockAllocations') ||
    can('requisitions', 'update') ||
    can('sales', 'update');

  const findBranchRecipe = (productId: string, targetBranchId: string) => {
    const candidates = recipes.filter(
      (r) => r.finishedProductId === productId && r.isActive && !r.deletedAt
    );
    return (
      candidates.find(
        (r) => Array.isArray(r.branchIds) && r.branchIds.length > 0 && r.branchIds.includes(targetBranchId)
      ) || candidates.find((r) => !r.branchIds || r.branchIds.length === 0)
    );
  };

  const isProductSellableInBranch = (
    p: (typeof products)[number],
    targetBranchId: string,
    includeOverride = false
  ) => {
    if (findBranchRecipe(p.id, targetBranchId)) return true;
    if (p.allowDirectSale) {
      return includeOverride || (p.branchStocks?.[targetBranchId] ?? 0) > 0;
    }
    return false;
  };

  const selectableSaleProducts = useMemo(() => {
    const editingProductIds = editingSale
      ? new Set((editingSale.items || []).map((i) => i.productId))
      : new Set<string>();
    return products.filter(
      (p) =>
        isProductSellableInBranch(p, branchId, manualOverride) ||
        (editingSale !== null && editingProductIds.has(p.id))
    );
  }, [products, branchId, recipes, editingSale, manualOverride]);

  // Clean up isolated single-receipt print attribute after browser print dialog closes
  useEffect(() => {
    const onAfterPrint = () => {
      document.body.removeAttribute('data-print-mode');
      setPrintingSale(null);
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('afterprint', onAfterPrint);
      document.body.removeAttribute('data-print-mode');
    };
  }, []);

  const handlePrintSingleReceipt = (sale: Sale) => {
    flushSync(() => {
      setPrintingSale(sale);
    });
    document.body.setAttribute('data-print-mode', 'single-sale');
    window.print();
    window.setTimeout(() => {
      document.body.removeAttribute('data-print-mode');
      setPrintingSale(null);
    }, 1000);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const monthStr = todayStr.slice(0, 7);

    return sales.filter((s) => {
      if (filterBy === 'BRANCH' && branchFilter !== 'ALL') {
        if (s.branchId !== branchFilter) return false;
      } else if (!hasAllBranches && !effectiveAllowedBranchIds.has(s.branchId)) {
        return false;
      }
      if (filterBy === 'CATEGORY' && categoryFilter !== 'ALL') {
        const matchesCat = s.items.some((it) => {
          const prod = products.find((x) => x.id === it.productId);
          return prod?.categoryId === categoryFilter;
        });
        if (!matchesCat) return false;
      }
      if (filterBy === 'PRODUCT' && productFilter !== 'ALL') {
        if (!s.items.some((it) => it.productId === productFilter)) return false;
      }
      if (filterBy === 'PAYMENT' && paymentFilter !== 'ALL') {
        if (s.paymentMethod !== paymentFilter) return false;
      }
      if (filterBy === 'DATE') {
        if (rangeMode === 'daily' && s.createdAt.slice(0, 10) !== todayStr)
          return false;
        if (
          rangeMode === 'weekly' &&
          now.getTime() - new Date(s.createdAt).getTime() > 7 * 86400000
        )
          return false;
        if (rangeMode === 'monthly' && s.createdAt.slice(0, 7) !== monthStr)
          return false;
        if (rangeMode === 'custom') {
          const d = s.createdAt.slice(0, 10);
          if (customStart && d < customStart) return false;
          if (customEnd && d > customEnd) return false;
        }
      }
      if (!q) return true;
      const itemMatch = s.items.some((it) => {
        const prod = products.find((x) => x.id === it.productId);
        const catName = prod ? getCategoryName(prod.categoryId) : '';
        return (
          (prod &&
            (prod.name.toLowerCase().includes(q) ||
              prod.sku.toLowerCase().includes(q) ||
              prod.barcode.toLowerCase().includes(q))) ||
          catName.toLowerCase().includes(q)
        );
      });
      return (
        s.invoiceNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.paymentMethod.toLowerCase().includes(q) ||
        itemMatch
      );
    });
  }, [
    sales,
    products,
    filterBy,
    branchFilter,
    categoryFilter,
    productFilter,
    paymentFilter,
    hasAllBranches,
    effectiveAllowedBranchIds,
    search,
    rangeMode,
    customStart,
    customEnd,
  ]);

  const pagination = useTablePagination(filtered);

  const openCreate = () => {
    setEditingSale(null);
    const defaultBr =
      (branchFilter !== 'ALL' ? branchFilter : '') ||
      allowedBranches.find((b) => b.id === user?.branchId)?.id ||
      allowedBranches[0]?.id ||
      user?.branchId ||
      'branch-piassa';

    const sellable = products.filter((p) => isProductSellableInBranch(p, defaultBr, false));
    const defaultProd =
      sellable.find((p) => (p.branchStocks?.[defaultBr] ?? 0) > 0) || sellable[0];

    setCustomerName('Walk-in Guest');
    setBranchId(defaultBr);
    setPaymentMethod('TELEBIRR');
    setDiscountType('FIXED');
    setDiscountValue('0');
    setManualOverride(false);
    setSaleLines(
      defaultProd
        ? [
            {
              productId: defaultProd.id,
              quantity: 1,
              unitPrice: defaultProd.sellingPrice || 0,
            },
          ]
        : []
    );
    setModalOpen(true);
  };

  const openEdit = (s: Sale) => {
    setEditingSale(s);
    setCustomerName(s.customerName);
    setBranchId(s.branchId);
    setPaymentMethod(s.paymentMethod);
    setDiscountType(s.discountType || 'FIXED');
    setDiscountValue(String(s.discountValue ?? s.discount ?? 0));
    setManualOverride(Boolean(s.manualOverride));
    setSaleLines(
      s.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      }))
    );
    setModalOpen(true);
  };

  // System automatically verifies which salesperson / allocation account owns the recipe ingredients in this branch
  const verifiedSeller = useMemo(() => {
    if (!user) return {id: '', name: ''};
    if (editingSale?.salesPersonId) {
      const matched = allocations.find((a) => a.salesPersonId === editingSale.salesPersonId);
      return {
        id: editingSale.salesPersonId,
        name: matched?.salesPersonName || editingSale.createdBy || user.fullName,
      };
    }
    const allActive = allocations.filter((a) => a.status === 'ACTIVE');
    const neededIngIds = new Set<string>();
    for (const line of saleLines) {
      const rec = findBranchRecipe(line.productId, branchId);
      if (!rec || manualOverride) continue;
      for (const ing of rec.ingredients) neededIngIds.add(ing.ingredientId);
    }

    const userMatchesNeeded =
      neededIngIds.size > 0
        ? allActive.some(
            (a) =>
              a.salesPersonId === user.id &&
              a.branchId === branchId &&
              neededIngIds.has(a.productId)
          )
        : allActive.some((a) => a.salesPersonId === user.id && a.branchId === branchId);

    if (userMatchesNeeded || !canSelectSalesPerson) {
      return {id: user.id, name: user.fullName};
    }

    const branchMatch =
      (neededIngIds.size > 0
        ? allActive.find((a) => a.branchId === branchId && neededIngIds.has(a.productId))
        : undefined) || allActive.find((a) => a.branchId === branchId);

    if (branchMatch) {
      return {id: branchMatch.salesPersonId, name: branchMatch.salesPersonName};
    }
    return {id: user.id, name: user.fullName};
  }, [user, editingSale, allocations, saleLines, branchId, manualOverride, canSelectSalesPerson, recipes]);

  const effectiveSellerId = verifiedSeller.id;

  // Live Prepared Product Stock Preview inside Modal (Deducted directly from Products on Sale)
  const productStockPreview = useMemo(() => {
    const cartTotals = new Map<string, number>();
    return saleLines.map((line) => {
      const prod = products.find((p) => p.id === line.productId);
      const rec = findBranchRecipe(line.productId, branchId);
      const prior = cartTotals.get(line.productId) || 0;
      const qty = Number(line.quantity) || 0;
      const totalCartQty = Number((prior + qty).toFixed(4));
      cartTotals.set(line.productId, totalCartQty);
      const branchStock = prod?.branchStocks?.[branchId] ?? 0;
      const remainingAfter = Number((branchStock - totalCartQty).toFixed(4));
      return {
        productId: line.productId,
        name: prod?.name || line.productId,
        sku: prod?.sku || '—',
        barcode: prod?.barcode || '—',
        category: prod ? getCategoryName(prod.categoryId) : 'Uncategorized',
        recipeName: rec?.name || '',
        hasRecipe: Boolean(rec),
        allowDirectSale: Boolean(prod?.allowDirectSale),
        unit: prod?.unit || 'Unit',
        branchStock,
        lineQty: qty,
        totalCartQty,
        remainingAfter,
        insufficient: !manualOverride && remainingAfter < -0.0001,
      };
    });
  }, [saleLines, products, recipes, categories, branchId, manualOverride]);

  const subtotal = Number(
    saleLines.reduce((s, l) => s + l.quantity * l.unitPrice, 0).toFixed(2)
  );
  const rawDiscVal = Number(discountValue || 0);
  const discountValidationError = useMemo(() => {
    if (Number.isNaN(rawDiscVal) || rawDiscVal < 0) {
      return 'Discount value cannot be negative.';
    }
    if (discountType === 'PERCENTAGE' && rawDiscVal > 100) {
      return 'Percentage discount cannot exceed 100%.';
    }
    if (discountType === 'FIXED' && rawDiscVal > subtotal) {
      return `Fixed discount cannot exceed subtotal (${subtotal.toLocaleString()} ${currency}).`;
    }
    return '';
  }, [rawDiscVal, discountType, subtotal, currency]);

  const discountAmount = discountValidationError
    ? 0
    : discountType === 'PERCENTAGE'
    ? Number((subtotal * (rawDiscVal / 100)).toFixed(2))
    : Number(rawDiscVal.toFixed(2));
  const netSubtotal = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));
  const taxNum = Number((netSubtotal * 0.15).toFixed(2));
  const grandTotal = Number((netSubtotal + taxNum).toFixed(2));

  const formatSaleDiscountLabel = (s: Sale) => {
    const dAmt = s.discountAmount ?? s.discount ?? 0;
    if (s.discountType === 'PERCENTAGE') {
      return `Percentage (${s.discountValue ?? 0}%): -${dAmt.toLocaleString()} ${currency}`;
    }
    return `Fixed Amount: -${dAmt.toLocaleString()} ${currency}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (discountValidationError) {
      toast('Invalid Discount', discountValidationError, 'error');
      return;
    }
    setSaving(true);
    const invoiceNumber = editingSale
      ? editingSale.invoiceNumber
      : `INV-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
    const payload = {
      invoiceNumber,
      customerName,
      branchId,
      paymentMethod,
      items: saleLines,
      discountType,
      discountValue: rawDiscVal,
      discount: discountAmount,
      manualOverride,
      salesPersonId: effectiveSellerId || undefined,
    };

    try {
      if (editingSale) {
        if (!isOnline) {
          toast('Offline Mode', 'Editing existing sales invoices requires an active connection.', 'warning');
          return;
        }
        await api.put(`/sales/${editingSale.id}`, payload);
        toast(
          'Sale Updated',
          `${editingSale.invoiceNumber} updated and stock/recipe allocations adjusted.`,
          'success'
        );
        setModalOpen(false);
        await refreshData();
        return;
      }

      if (!isOnline) {
        queueOfflineAction('CREATE_SALE', payload, (prev) => ({
          ...prev,
          sales: [
            {
              id: `sale-off-${Date.now()}`,
              invoiceNumber,
              customerName,
              branchId,
              paymentMethod,
              items: saleLines.map((l) => ({
                ...l,
                unitCost:
                  prev.products.find((p) => p.id === l.productId)?.costPrice || 0,
              })),
              subtotal,
              discountType,
              discountValue: rawDiscVal,
              discountAmount,
              discount: discountAmount,
              tax: taxNum,
              totalAmount: grandTotal,
              totalCogs: 0,
              manualOverride,
              createdBy: `${prev.user.fullName} (Offline)`,
              createdAt: new Date().toISOString(),
              deletedAt: null,
            },
            ...prev.sales,
          ],
        }));
        toast(
          'Sale Saved Offline',
          `${invoiceNumber} queued locally and will deduct stock on server sync.`,
          'warning'
        );
        setModalOpen(false);
        return;
      }

      const res = await api.post<Sale>('/sales', payload);
      const soldSummary = res.data.items
        .map((it) => {
          const p = products.find((x) => x.id === it.productId);
          return `${p?.name || it.productId}: -${it.quantity} ${p?.unit || 'Unit'}`;
        })
        .join(' · ');

      toast(
        'Sale Recorded',
        soldSummary
          ? `${invoiceNumber} completed. Deducted from Products: ${soldSummary}`
          : `${invoiceNumber} completed with automatic Products stock deduction.`,
        'success'
      );
      setModalOpen(false);
      await refreshData();
    } catch (err) {
      toast('Sale Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSoftDelete = async (s: Sale) => {
    const ok = await confirm({
      title: 'Confirm Delete Sale Invoice',
      message: `Are you sure you want to delete ${s.invoiceNumber} (${s.totalAmount.toLocaleString()} ${currency})?`,
      confirmLabel: 'Confirm Delete',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/sales/${s.id}`);
      toast('Sale Deleted', `${s.invoiceNumber} archived.`, 'success');
      await refreshData();
    } catch (err) {
      toast('Delete Failed', getErrorMessage(err), 'error');
    }
  };

  const handleImportSales = async () => {
    if (importRows.length === 0) return;
    setSaving(true);
    const defaultBr =
      (branchFilter !== 'ALL' ? branchFilter : '') ||
      allowedBranches.find((b) => b.id === user?.branchId)?.id ||
      allowedBranches[0]?.id ||
      user?.branchId;
    try {
      const res = await api.post<{imported: number}>('/sales/import', {
        rows: importRows,
        branchId: defaultBr,
      });
      toast('POS Import Complete', `Imported ${res.data.imported} sales records.`, 'success');
      setImportOpen(false);
      setImportRows([]);
      await refreshData();
    } catch (err) {
      toast('Import Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const getSaleSoldDisplay = (s: Sale) => {
    const categoryNames: string[] = [];
    const productNames: string[] = [];
    for (const item of s.items) {
      const prod = products.find((x) => x.id === item.productId);
      const catName = prod ? getCategoryName(prod.categoryId) : 'Uncategorized';
      if (!categoryNames.includes(catName)) categoryNames.push(catName);
      productNames.push(`${item.quantity}x ${prod?.name || item.productId}`);
    }
    return {
      categorySummary: categoryNames.join(', ') || '—',
      productSummary: productNames.join(', ') || '—',
    };
  };

  const exportRows = filtered.map((s) => {
    const {categorySummary, productSummary} = getSaleSoldDisplay(s);
    return {
      invoiceNumber: s.invoiceNumber,
      customerName: s.customerName,
      productCategory: categorySummary,
      productName: productSummary,
      branch: branches.find((b) => b.id === s.branchId)?.name || s.branchId,
      paymentMethod: s.paymentMethod,
      subtotal: s.subtotal,
      discountType: s.discountType || 'FIXED',
      discountAmount: s.discountAmount ?? s.discount ?? 0,
      tax: s.tax,
      totalAmount: s.totalAmount,
      totalCogs: s.totalCogs,
      date: new Date(s.createdAt).toLocaleString(),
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
            Sales Orders & POS Checkout
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            POS sales of recipe-configured menu items and received direct-sale products (e.g. Packed Water) with dual discount modes and automatic Products stock deduction.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
          {can('sales', 'create') && (
            <>
              <button
                type="button"
                onClick={openCreate}
                style={{backgroundColor: 'var(--brand-btn)'}}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white hover:opacity-95 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                New Sale / POS
              </button>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-[var(--brand-primary)] bg-white dark:bg-slate-900 text-black dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import POS
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => triggerPrint()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-[var(--brand-primary)] bg-white dark:bg-slate-900 text-black dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print All Sales
          </button>
          <ExportToolbar
            filename="guansa-sales"
            title="Sales Report"
            columns={[
              {header: 'Invoice', key: 'invoiceNumber'},
              {header: 'Customer', key: 'customerName'},
              {header: 'Product Category', key: 'productCategory'},
              {header: 'Product Name', key: 'productName'},
              {header: 'Branch', key: 'branch'},
              {header: 'Payment', key: 'paymentMethod'},
              {header: 'Subtotal', key: 'subtotal'},
              {header: 'Discount Mode', key: 'discountType'},
              {header: 'Discount Amt', key: 'discountAmount'},
              {header: `Total (${currency})`, key: 'totalAmount'},
              {header: 'COGS', key: 'totalCogs'},
              {header: 'Date', key: 'date'},
            ]}
            rows={exportRows}
          />
        </div>
      </div>

      {/* Filter Bar with Filter by Dropdown & Contextual Sub-Filter */}
      <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-black dark:text-white absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice #, customer, SKU, barcode..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="sales-filter-by"
              className="text-xs font-semibold text-black dark:text-white"
            >
              Filter by
            </label>
            <select
              id="sales-filter-by"
              aria-label="Filter by"
              value={filterBy}
              onChange={(e) => {
                const next = e.target.value as SalesFilterBy;
                setFilterBy(next);
                if (next !== 'BRANCH') setBranchFilter('ALL');
                if (next !== 'CATEGORY') setCategoryFilter('ALL');
                if (next !== 'PRODUCT') setProductFilter('ALL');
                if (next !== 'PAYMENT') setPaymentFilter('ALL');
                if (next !== 'DATE') {
                  setRangeMode('all');
                  setCustomStart('');
                  setCustomEnd('');
                }
              }}
              className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white font-medium"
            >
              <option value="ALL">All Sales</option>
              <option value="CATEGORY">Category</option>
              <option value="DATE">Date</option>
              <option value="PRODUCT">Product</option>
              <option value="BRANCH">Branch</option>
              <option value="PAYMENT">Payment Method</option>
            </select>
          </div>
        </div>

        {filterBy !== 'ALL' && (
          <div className="pt-3 border-t border-[var(--brand-primary)]/20 flex flex-wrap items-center justify-end gap-3">
            {filterBy === 'CATEGORY' && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-black dark:text-white">Category:</span>
                <select
                  aria-label="Select Category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                >
                  <option value="ALL">All Product Categories</option>
                  {productCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {filterBy === 'PRODUCT' && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-black dark:text-white">Product:</span>
                <select
                  aria-label="Select Product"
                  value={productFilter}
                  onChange={(e) => setProductFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                >
                  <option value="ALL">All Products</option>
                  {filterProductsList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {filterBy === 'BRANCH' && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-black dark:text-white">Branch:</span>
                <BranchFilterSelect value={branchFilter} onChange={setBranchFilter} />
              </div>
            )}

            {filterBy === 'PAYMENT' && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-black dark:text-white">Payment:</span>
                <select
                  aria-label="Select Payment Method"
                  value={paymentFilter}
                  onChange={(e) =>
                    setPaymentFilter(
                      e.target.value as 'ALL' | 'CASH' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CARD'
                    )
                  }
                  className="px-3 py-1.5 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                >
                  <option value="ALL">All Payment Methods</option>
                  <option value="CASH">Cash</option>
                  <option value="TELEBIRR">Telebirr</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CARD">Card</option>
                </select>
              </div>
            )}

            {filterBy === 'DATE' && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-black dark:text-white">Date Range:</span>
                <select
                  aria-label="Select Date Range"
                  value={rangeMode}
                  onChange={(e) => setRangeMode(e.target.value as DateRangeMode)}
                  className="px-3 py-1.5 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                >
                  <option value="all">All Dates</option>
                  <option value="daily">Today (Daily)</option>
                  <option value="weekly">Last 7 Days (Weekly)</option>
                  <option value="monthly">This Month (Monthly)</option>
                  <option value="custom">Custom Range</option>
                </select>
                {rangeMode === 'custom' && (
                  <>
                    <span className="text-xs font-medium text-black dark:text-white">From:</span>
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                    />
                    <span className="text-xs font-medium text-black dark:text-white">To:</span>
                    <input
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                    />
                  </>
                )}
              </div>
            )}
          </div>
        )}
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

      {/* Sales Table */}
      <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
              <th className="py-3.5 px-4">Invoice #</th>
              <th className="py-3.5 px-4">Customer</th>
              <th className="py-3.5 px-4">Product Category</th>
              <th className="py-3.5 px-4">Product Name</th>
              <th className="py-3.5 px-4">Branch</th>
              <th className="py-3.5 px-4">Payment</th>
              <th className="py-3.5 px-4 text-right">Discount</th>
              <th className="py-3.5 px-4 text-right">Total ({currency})</th>
              <th className="py-3.5 px-4 text-right">COGS ({currency})</th>
              <th className="py-3.5 px-4">Cashier / Seller</th>
              <th className="py-3.5 px-4">Date</th>
              <th className="py-3.5 px-4 text-right no-print">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm">
            {pagination.paginatedItems.map((s) => {
              const br = branches.find((b) => b.id === s.branchId);
              const hasRecipe = s.items.some((i) => i.recipeUsed);
              const discAmt = s.discountAmount ?? s.discount ?? 0;
              const {categorySummary, productSummary} = getSaleSoldDisplay(s);
              return (
                <tr key={s.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-black dark:text-white whitespace-nowrap">
                    {s.invoiceNumber}
                    {hasRecipe && (
                      <span className="ml-2 text-[11px] font-sans text-emerald-700 dark:text-emerald-400">
                        · Recipe
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-black dark:text-white">{s.customerName}</td>
                  <td className="py-3 px-4 text-xs text-black dark:text-white max-w-[160px] truncate" title={categorySummary}>
                    {categorySummary}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-black dark:text-white max-w-[240px] truncate" title={productSummary}>
                    {productSummary}
                  </td>
                  <td className="py-3 px-4 text-xs text-black dark:text-white whitespace-nowrap">{br?.code || s.branchId}</td>
                  <td className="py-3 px-4 text-xs font-mono text-black dark:text-white">{s.paymentMethod}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-black dark:text-white">
                    {discAmt > 0
                      ? s.discountType === 'PERCENTAGE'
                        ? `-${discAmt.toLocaleString()} (${s.discountValue ?? 0}%)`
                        : `-${discAmt.toLocaleString()} ${currency}`
                      : '0'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-bold text-black dark:text-white">
                    {s.totalAmount.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-black dark:text-white">
                    {s.totalCogs.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-xs text-black dark:text-white">{s.createdBy}</td>
                  <td className="py-3 px-4 text-xs font-mono text-black dark:text-white whitespace-nowrap">
                    {new Date(s.createdAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap no-print">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setViewingSale(s)}
                        className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="View receipt & recipe consumption"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrintSingleReceipt(s)}
                        className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Print single receipt"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                      {can('sales', 'update') && (
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit sales order"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      )}
                      {can('sales', 'delete') && (
                        <button
                          type="button"
                          onClick={() => void handleSoftDelete(s)}
                          className="p-1.5 rounded-lg text-black dark:text-white hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          title="Delete sale"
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
                <td colSpan={12} className="py-10 text-center text-xs text-black dark:text-white">
                  No sales orders match your filter criteria.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* New / Edit Sale Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingSale
            ? `Edit Sales Order — ${editingSale.invoiceNumber}`
            : 'POS Checkout / Record Sales Order'
        }
        subtitle={
          editingSale
            ? 'Modify customer, outlet, discount mode, payment method, or line items.'
            : 'Sell recipe-configured products or direct-sale products already received into branch stock.'
        }
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Customer Name
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Outlet / Branch
              </label>
              <select
                value={branchId}
                onChange={(e) => {
                  const nextBr = e.target.value;
                  setBranchId(nextBr);
                  if (!editingSale) {
                    const eligible = products.filter((p) =>
                      isProductSellableInBranch(p, nextBr, manualOverride)
                    );
                    const first =
                      eligible.find((p) => (p.branchStocks?.[nextBr] ?? 0) > 0) ||
                      eligible[0];
                    setSaleLines(
                      first
                        ? [
                            {
                              productId: first.id,
                              quantity: 1,
                              unitPrice: first.sellingPrice || 0,
                            },
                          ]
                        : []
                    );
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
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(
                    e.target.value as 'CASH' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CARD'
                  )
                }
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                <option value="CASH">Cash</option>
                <option value="TELEBIRR">Telebirr</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CARD">Card</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-black dark:text-white">
                Line Items (Recipe-Configured or Direct-Sale Received Products)
              </label>
              <button
                type="button"
                disabled={selectableSaleProducts.length === 0}
                onClick={() => {
                  const first =
                    selectableSaleProducts.find(
                      (p) => (p.branchStocks?.[branchId] ?? 0) > 0
                    ) || selectableSaleProducts[0];
                  if (!first) return;
                  setSaleLines((prev) => [
                    ...prev,
                    {
                      productId: first.id,
                      quantity: 1,
                      unitPrice: first.sellingPrice || 0,
                    },
                  ]);
                }}
                className="text-xs font-semibold hover:underline disabled:opacity-40"
                style={{color: 'var(--brand-primary)'}}
              >
                + Add Line Item
              </button>
            </div>

            {selectableSaleProducts.length === 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                No sellable products in this branch yet. Configure a recipe in{' '}
                <Link to="/recipes" onClick={() => setModalOpen(false)} className="font-bold underline">
                  Recipes
                </Link>{' '}
                or receive stock for direct-sale items (e.g. Packed Water) via{' '}
                <Link to="/inventory" onClick={() => setModalOpen(false)} className="font-bold underline">
                  Inventory &rarr; Receive Stock
                </Link>
                .
              </div>
            )}

            {saleLines.length > 0 && (
              <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-semibold text-black dark:text-white">
                <span className="col-span-5">Sellable Product</span>
                <span className="col-span-2">Amount (Qty)</span>
                <span className="col-span-2">Unit Price ({currency})</span>
                <span className="col-span-2 text-right">Total ({currency})</span>
                <span className="col-span-1 text-center">Action</span>
              </div>
            )}

            {saleLines.map((line, idx) => {
              const selProd = products.find((x) => x.id === line.productId);
              const selAvail = selProd?.branchStocks?.[branchId] ?? 0;
              return (
                <div key={idx} className="space-y-1">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={line.productId}
                      onChange={(e) => {
                        const p = products.find((x) => x.id === e.target.value);
                        setSaleLines((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  productId: e.target.value,
                                  unitPrice: p?.sellingPrice || row.unitPrice,
                                }
                              : row
                          )
                        );
                      }}
                      className="col-span-5 px-3 py-2 text-xs rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                    >
                      {selectableSaleProducts.length === 0 ? (
                        <option value="">No sellable products available</option>
                      ) : (
                        selectableSaleProducts.map((p) => {
                          const brQty = p.branchStocks?.[branchId] ?? 0;
                          const rec = findBranchRecipe(p.id, branchId);
                          return (
                            <option key={p.id} value={p.id}>
                              {p.name} · {p.sku} · Stock: {brQty} {p.unit} · {p.sellingPrice} {currency}{' '}
                              {rec ? '★ Recipe' : '✓ Direct Stock'}
                            </option>
                          );
                        })
                      )}
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      aria-label="Amount (Qty)"
                      value={line.quantity}
                      onChange={(e) =>
                        setSaleLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? {...row, quantity: Number(e.target.value)} : row
                          )
                        )
                      }
                      className="col-span-2 px-2.5 py-2 text-xs font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      aria-label={`Unit Price (${currency})`}
                      value={line.unitPrice}
                      onChange={(e) =>
                        setSaleLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? {...row, unitPrice: Number(e.target.value)} : row
                          )
                        )
                      }
                      className="col-span-2 px-2.5 py-2 text-xs font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                    />
                    <div className="col-span-2 text-right text-xs font-mono font-semibold text-black dark:text-white tabular-nums pr-1">
                      {((line.quantity || 0) * (line.unitPrice || 0)).toLocaleString()}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSaleLines((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-1 p-1.5 text-black dark:text-white hover:text-red-600 flex justify-center"
                      title="Remove line item"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {selProd && (
                    <p className="text-[11px] font-mono text-black/80 dark:text-white/80 px-1">
                      SKU: {selProd.sku} · Barcode: {selProd.barcode} · Category:{' '}
                      {getCategoryName(selProd.categoryId)} · Prepared Stock: {selAvail} {selProd.unit} · Price:{' '}
                      {selProd.sellingPrice} {currency}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Live Prepared Products Stock Deduction Preview */}
          {productStockPreview.length > 0 && (
            <div className="rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800/60 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="flex items-center gap-2 text-xs font-semibold"
                  style={{color: 'var(--brand-primary)'}}
                >
                  <ChefHat className="w-4 h-4" />
                  Prepared Products Stock Impact (Deducted from Products on Sale)
                </div>
                <span className="text-[11px] font-mono text-black dark:text-white">
                  Seller: {verifiedSeller.name || user?.fullName}
                </span>
              </div>
              <div className="space-y-1.5 text-xs">
                {productStockPreview.map((item, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-2 text-black dark:text-white font-mono"
                  >
                    <div>
                      <span className="font-semibold">{item.name}</span>{' '}
                      <span className="text-[11px] text-black/80 dark:text-white/80">
                        ({item.sku} · {item.category} ·{' '}
                        {item.hasRecipe
                          ? item.recipeName
                          : item.allowDirectSale
                          ? 'Direct POS Sale (No Recipe)'
                          : 'No Active Recipe'}
                        )
                      </span>
                    </div>
                    {!item.hasRecipe && !item.allowDirectSale ? (
                      <span className="text-red-600 dark:text-red-400 font-bold">
                        Configure Recipe First
                      </span>
                    ) : item.insufficient ? (
                      <span className="text-red-600 dark:text-red-400 font-bold">
                        In Products: {item.branchStock} {item.unit} — Insufficient stock ({item.allowDirectSale ? 'receive stock via Inventory' : 'prepare via Recipes'})
                      </span>
                    ) : (
                      <span className="font-semibold" style={{color: 'var(--brand-primary)'}}>
                        In Products: {item.branchStock} &rarr; {item.remainingAfter} {item.unit} (-{item.lineQty})
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Dual Discount Controls & Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                    Discount Type
                  </label>
                  <select
                    aria-label="Discount Type"
                    value={discountType}
                    onChange={(e) => {
                      setDiscountType(e.target.value as DiscountType);
                      setDiscountValue('0');
                    }}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                  >
                    <option value="FIXED">Fixed Amount ({currency})</option>
                    <option value="PERCENTAGE">Percentage (%)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                    Discount Value ({discountType === 'PERCENTAGE' ? '%' : currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={discountType === 'PERCENTAGE' ? '100' : undefined}
                    step="0.01"
                    aria-label="Discount Value"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                  />
                </div>
              </div>
              {discountValidationError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  {discountValidationError}
                </p>
              )}
              {canSpecial('manualRecipeOverride') && (
                <label className="inline-flex items-center gap-2 text-xs text-black dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={manualOverride}
                    onChange={(e) => setManualOverride(e.target.checked)}
                  />
                  Manual Override (allow sale even if prepared product stock is insufficient)
                </label>
              )}
            </div>

            <div className="text-right space-y-1 text-xs font-mono tabular-nums">
              <p className="text-black dark:text-white">
                Subtotal: {subtotal.toLocaleString()} {currency}
              </p>
              <p className="text-black dark:text-white">
                Discount ({discountType === 'PERCENTAGE' ? `${rawDiscVal || 0}%` : 'Fixed'}): -
                {discountAmount.toLocaleString()} {currency}
              </p>
              <p className="text-black dark:text-white font-semibold">
                Net Subtotal: {netSubtotal.toLocaleString()} {currency}
              </p>
              <p className="text-black dark:text-white">
                VAT (15%): {taxNum.toFixed(2)} {currency}
              </p>
              <p className="text-lg font-bold text-black dark:text-white">
                Grand Total: {grandTotal.toFixed(2)} {currency}
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || saleLines.length === 0 || Boolean(discountValidationError)}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-5 py-2 text-sm font-semibold rounded-xl text-white disabled:opacity-50"
            >
              {saving ? 'Processing...' : editingSale ? 'Save Changes' : 'Complete Sale'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View / Print Single Sale Receipt Modal */}
      <Modal
        open={Boolean(viewingSale)}
        onClose={() => setViewingSale(null)}
        title={`Sales Invoice — ${viewingSale?.invoiceNumber}`}
        size="md"
      >
        {viewingSale && (() => {
          const discAmt = viewingSale.discountAmount ?? viewingSale.discount ?? 0;
          const netSub = Math.max(0, Number((viewingSale.subtotal - discAmt).toFixed(2)));
          return (
            <div className="space-y-4">
              <div className="flex justify-between text-xs text-black dark:text-white">
                <div>
                  <p className="font-semibold text-black dark:text-white">
                    Customer: {viewingSale.customerName}
                  </p>
                  <p>
                    Branch: {branches.find((b) => b.id === viewingSale.branchId)?.name || viewingSale.branchId}
                  </p>
                  <p>Payment: {viewingSale.paymentMethod}</p>
                </div>
                <div className="text-right font-mono">
                  <p>{new Date(viewingSale.createdAt).toLocaleString()}</p>
                  <p>Seller: {viewingSale.createdBy}</p>
                </div>
              </div>

              <div className="border border-[var(--brand-primary)] rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="border-b border-[var(--brand-primary)]/30 bg-white dark:bg-slate-900 text-black dark:text-white">
                    <tr>
                      <th className="py-2 px-3 text-left">Product Name</th>
                      <th className="py-2 px-3 text-left">Product Category</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Price</th>
                      <th className="py-2 px-3 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--brand-primary)]/20 text-black dark:text-white">
                    {viewingSale.items.map((item, i) => {
                      const p = products.find((x) => x.id === item.productId);
                      return (
                        <tr key={i}>
                          <td className="py-2 px-3">
                            <div className="font-medium">{p?.name || item.productId}</div>
                            {item.recipeDeductions?.map((d, j) => (
                              <div key={j} className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono">
                                Used: {d.deductedQty} {d.unit} {d.ingredientName}
                                {d.allocationUsedQty !== undefined && d.allocationTotalQty !== undefined
                                  ? ` · Allocation Used: ${d.allocationUsedQty}/${d.allocationTotalQty} ${d.unit} · Remaining: ${d.allocationRemainingQty ?? 0} ${d.unit}`
                                  : ''}
                              </div>
                            ))}
                          </td>
                          <td className="py-2 px-3 text-left text-black/80 dark:text-white/80">
                            {p ? getCategoryName(p.categoryId) : 'Uncategorized'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">{item.quantity}</td>
                          <td className="py-2 px-3 text-right font-mono">{item.unitPrice}</td>
                          <td className="py-2 px-3 text-right font-mono font-semibold">
                            {(item.quantity * item.unitPrice).toLocaleString()} {currency}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-end justify-between gap-4 pt-2">
                <div className="text-xs font-mono text-black dark:text-white space-y-0.5 tabular-nums">
                  <p>Subtotal: {viewingSale.subtotal.toLocaleString()} {currency}</p>
                  <p>Discount ({formatSaleDiscountLabel(viewingSale)})</p>
                  <p>Net Subtotal: {netSub.toLocaleString()} {currency}</p>
                  <p>VAT (15%): {viewingSale.tax.toLocaleString()} {currency}</p>
                  <p className="text-base font-bold pt-0.5">
                    Grand Total: {viewingSale.totalAmount.toLocaleString()} {currency}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handlePrintSingleReceipt(viewingSale)}
                  style={{backgroundColor: 'var(--brand-btn)'}}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-xl shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Receipt
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Isolated Single Sales Receipt Print Document */}
      {printingSale &&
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
                <p className="text-sm font-bold">SALES INVOICE</p>
                <p className="font-semibold">{printingSale.invoiceNumber}</p>
                <p>{new Date(printingSale.createdAt).toLocaleString()}</p>
              </div>
            </div>

            <div className="flex justify-between text-xs border-b border-slate-300 pb-3">
              <div>
                <p>
                  <strong>Customer:</strong> {printingSale.customerName}
                </p>
                <p>
                  <strong>Branch:</strong>{' '}
                  {branches.find((b) => b.id === printingSale.branchId)?.name ||
                    printingSale.branchId}
                </p>
              </div>
              <div className="text-right">
                <p>
                  <strong>Payment:</strong> {printingSale.paymentMethod}
                </p>
                <p>
                  <strong>Cashier / Seller:</strong> {printingSale.createdBy}
                </p>
              </div>
            </div>

            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300">
                  <th className="py-2 px-3 text-left">Product Name</th>
                  <th className="py-2 px-3 text-left">Product Category</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                  <th className="py-2 px-3 text-right">Unit Price</th>
                  <th className="py-2 px-3 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody>
                {printingSale.items.map((item, idx) => {
                  const p = products.find((x) => x.id === item.productId);
                  return (
                    <tr key={idx} className="border-b border-slate-200">
                      <td className="py-2 px-3">
                        <div className="font-semibold">{p?.name || item.productId}</div>
                        {item.recipeDeductions?.map((d, j) => (
                          <div key={j} className="text-[10px] font-mono">
                            Used: {d.deductedQty} {d.unit} {d.ingredientName}
                            {d.allocationUsedQty !== undefined &&
                            d.allocationTotalQty !== undefined
                              ? ` (Alloc Used: ${d.allocationUsedQty}/${d.allocationTotalQty} ${d.unit}, Rem: ${d.allocationRemainingQty ?? 0} ${d.unit})`
                              : ''}
                          </div>
                        ))}
                      </td>
                      <td className="py-2 px-3 text-left">
                        {p ? getCategoryName(p.categoryId) : 'Uncategorized'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">{item.quantity}</td>
                      <td className="py-2 px-3 text-right font-mono">
                        {item.unitPrice.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold">
                        {(item.quantity * item.unitPrice).toLocaleString()} {currency}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {(() => {
              const discAmt = printingSale.discountAmount ?? printingSale.discount ?? 0;
              const netSub = Math.max(0, Number((printingSale.subtotal - discAmt).toFixed(2)));
              return (
                <div className="text-right font-mono text-xs space-y-1 pt-2 tabular-nums">
                  <p>Subtotal: {printingSale.subtotal.toLocaleString()} {currency}</p>
                  {discAmt > 0 && (
                    <p>Discount ({formatSaleDiscountLabel(printingSale)})</p>
                  )}
                  <p>Net Subtotal: {netSub.toLocaleString()} {currency}</p>
                  <p>VAT (15%): {printingSale.tax.toLocaleString()} {currency}</p>
                  <p className="text-base font-bold">
                    Grand Total: {printingSale.totalAmount.toLocaleString()} {currency}
                  </p>
                </div>
              );
            })()}
            <p className="text-center text-[11px] pt-4 border-t border-slate-300">
              Thank you for choosing {company?.name || "Guansa Ma'ed"}!
            </p>
          </div>,
          document.body
        )}

      {/* POS Excel Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import POS Sales via Excel / CSV"
        subtitle="Upload an .xlsx or .csv export with columns: sku (or productName), quantity, unitPrice, customerName, paymentMethod."
        size="md"
      >
        <div className="space-y-4">
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) setImportRows(await parseExcelOrCsvFile(file));
            }}
            className="block w-full text-xs text-black dark:text-white file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border file:border-[var(--brand-primary)] file:text-xs file:font-semibold file:bg-white dark:file:bg-slate-800 file:text-black dark:file:text-white"
          />
          {importRows.length > 0 && (
            <p className="text-xs text-black dark:text-white">
              Parsed <strong>{importRows.length}</strong> sales rows ready to import.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importRows.length === 0 || saving}
              onClick={handleImportSales}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white disabled:opacity-50"
            >
              {saving ? 'Importing...' : `Import ${importRows.length} Rows`}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
