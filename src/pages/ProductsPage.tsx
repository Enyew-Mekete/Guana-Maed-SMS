import React, {useEffect, useMemo, useState} from 'react';
import {createPortal, flushSync} from 'react-dom';
import {
  Barcode,
  Edit2,
  ImagePlus,
  Package,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, getErrorMessage} from '../lib/api.ts';
import {parseExcelOrCsvFile} from '../lib/exportUtils.ts';
import {
  findDuplicateProductByBarcode,
  findDuplicateProductBySku,
  normalizeBarcode,
  normalizeSku,
  suggestNextUniqueBarcode,
  suggestNextUniqueSku,
} from '../lib/productCodeUtils.ts';
import type {Product} from '../types/index.ts';
import {BarcodeSvg, QrCodeImg} from '../components/ui/BarcodeDisplay.tsx';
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

export const ProductsPage: React.FC = () => {
  const {user, data, isOnline, can, refreshData, queueOfflineAction} = useAuth();
  const {toast, confirm} = useToast();
  const {branchFilter, setBranchFilter, allowedBranches, hasAllBranches} =
    useBranchFilter();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'LOW' | 'OUT'>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);
  const [printingLabelProduct, setPrintingLabelProduct] = useState<Product | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importRows, setImportRows] = useState<Array<Record<string, unknown>>>([]);
  const [saving, setSaving] = useState(false);

  // Form states
  const [sourceMaterialId, setSourceMaterialId] = useState('');
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [unit, setUnit] = useState('Piece');
  const [variant, setVariant] = useState('');
  const [costPrice, setCostPrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [reorderLevel, setReorderLevel] = useState('10');
  const [currentQty, setCurrentQty] = useState('0');
  const [branchId, setBranchId] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [trackExpiry, setTrackExpiry] = useState(false);
  const [isFinishedGood, setIsFinishedGood] = useState(true);
  const [allowDirectSale, setAllowDirectSale] = useState(true);

  const products = data?.products || [];
  const categories = data?.categories || [];
  const allocations = data?.allocations || [];
  const currency = data?.config?.company?.currency || 'ETB';

  // Separate Product Categories from Raw Material Categories
  const productCategories = useMemo(() => {
    const list = categories.filter((c) => c.categoryType !== 'RAW_MATERIAL');
    return list.length > 0 ? list : categories;
  }, [categories]);

  // Exclude pure Raw Materials from Product Catalog & Barcode Registry (show ONLY prepared recipe goods & direct-sale products)
  const catalogProducts = useMemo(
    () => products.filter((p) => p.isFinishedGood || Boolean(p.allowDirectSale)),
    [products]
  );

  // Available Raw Materials selectable when registering a new product
  const availableRawMaterials = useMemo(() => {
    const rawMats = products.filter((p) => !p.isFinishedGood && !p.deletedAt);
    const activeAllocMap = new Map<string, number>();
    for (const a of allocations) {
      if (a.status !== 'ACTIVE') continue;
      if (branchFilter !== 'ALL' && a.branchId !== branchFilter) continue;
      if (
        branchFilter === 'ALL' &&
        !hasAllBranches &&
        !allowedBranches.some((b) => b.id === a.branchId)
      ) {
        continue;
      }
      activeAllocMap.set(
        a.productId,
        Number(((activeAllocMap.get(a.productId) || 0) + a.remainingQty).toFixed(4))
      );
    }

    return rawMats.map((m) => {
      const storeQty =
        branchFilter !== 'ALL'
          ? m.branchStocks?.[branchFilter] ?? 0
          : hasAllBranches
          ? m.currentQty
          : allowedBranches.reduce((s, b) => s + (m.branchStocks?.[b.id] ?? 0), 0);
      const allocRem = activeAllocMap.get(m.id) || 0;
      return {
        product: m,
        allocRem,
        storeQty,
        hasActiveAlloc: allocRem > 0,
      };
    });
  }, [products, allocations, branchFilter, hasAllBranches, allowedBranches]);

  const getScopedQty = (p: Product) => {
    if (branchFilter !== 'ALL') {
      return p.branchStocks?.[branchFilter] ?? 0;
    }
    if (hasAllBranches) return p.currentQty;
    return allowedBranches.reduce(
      (sum, b) => sum + (p.branchStocks?.[b.id] ?? 0),
      0
    );
  };

  useEffect(() => {
    const onAfterPrint = () => {
      document.body.removeAttribute('data-print-mode');
      setPrintingLabelProduct(null);
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('afterprint', onAfterPrint);
      document.body.removeAttribute('data-print-mode');
    };
  }, []);

  const handlePrintSingleLabel = (p: Product) => {
    flushSync(() => {
      setPrintingLabelProduct(p);
    });
    document.body.setAttribute('data-print-mode', 'single-label');
    window.print();
    window.setTimeout(() => {
      document.body.removeAttribute('data-print-mode');
      setPrintingLabelProduct(null);
    }, 1000);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalogProducts.filter((p) => {
      if (branchFilter !== 'ALL') {
        if (!hasProductInBranch(p, branchFilter)) return false;
      } else if (!hasAllBranches) {
        if (!allowedBranches.some((b) => hasProductInBranch(p, b.id))) return false;
      }
      const qty = getScopedQty(p);
      if (catFilter !== 'ALL' && p.categoryId !== catFilter) return false;
      if (stockFilter === 'LOW' && (qty > p.reorderLevel || qty <= 0))
        return false;
      if (stockFilter === 'OUT' && qty > 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.variant.toLowerCase().includes(q)
      );
    });
  }, [catalogProducts, search, catFilter, stockFilter, branchFilter, hasAllBranches, allowedBranches]);

  const pagination = useTablePagination(filtered);

  const defaultBranchId =
    (branchFilter !== 'ALL' ? branchFilter : '') ||
    allowedBranches.find((b) => b.id === user?.branchId)?.id ||
    allowedBranches[0]?.id ||
    user?.branchId ||
    'branch-bole';

  const duplicateSkuProduct = useMemo(() => {
    if (!sku.trim()) return undefined;
    return findDuplicateProductBySku(products, sku, editing?.id);
  }, [products, sku, editing]);

  const duplicateBarcodeProduct = useMemo(() => {
    if (!barcode.trim()) return undefined;
    return findDuplicateProductByBarcode(products, barcode, editing?.id);
  }, [products, barcode, editing]);

  const openCreate = () => {
    const initialSku = suggestNextUniqueSku(products);
    const initialBarcode = suggestNextUniqueBarcode(products);
    const defaultMat =
      availableRawMaterials.find((r) => r.hasActiveAlloc || r.storeQty > 0)?.product ||
      availableRawMaterials[0]?.product;

    setEditing(null);
    setSourceMaterialId(defaultMat?.id || '');
    setName(defaultMat?.name || '');
    setSku(initialSku);
    setBarcode(initialBarcode);
    setCategoryId(productCategories[0]?.id || 'cat-food');
    setUnit(defaultMat?.unit || 'Piece');
    setVariant('');
    setCostPrice(String(defaultMat?.costPrice ?? 0));
    setSellingPrice('0');
    setReorderLevel(
      String(data?.config?.notifications?.defaultReorderLevel ?? 10)
    );
    setCurrentQty('0');
    setBranchId(defaultBranchId);
    setImageUrl('');
    setTrackExpiry(false);
    setIsFinishedGood(true);
    setAllowDirectSale(true);
    setModalOpen(true);

    if (isOnline) {
      api
        .get<{sku: string; barcode: string}>('/products/next-codes')
        .then((res) => {
          if (res.data?.sku) {
            setSku((prev) => (prev === initialSku ? res.data.sku : prev));
          }
          if (res.data?.barcode) {
            setBarcode((prev) =>
              prev === initialBarcode ? res.data.barcode : prev
            );
          }
        })
        .catch(() => {
          // keep local sequential fallback
        });
    }
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    const matchedRaw = availableRawMaterials.find(
      (r) => r.product.id === p.id || r.product.name.toLowerCase() === p.name.toLowerCase()
    );
    setSourceMaterialId(matchedRaw ? matchedRaw.product.id : '__existing__');
    setName(p.name);
    setSku(p.sku);
    setBarcode(p.barcode);
    setCategoryId(p.categoryId);
    setUnit(p.unit);
    setVariant(p.variant);
    setCostPrice(String(p.costPrice));
    setSellingPrice(String(p.sellingPrice));
    setReorderLevel(String(p.reorderLevel));
    setCurrentQty(String(getScopedQty(p)));
    setBranchId(defaultBranchId);
    setImageUrl(p.imageUrl || '');
    setTrackExpiry(p.trackExpiry);
    setIsFinishedGood(p.isFinishedGood);
    setAllowDirectSale(Boolean(p.allowDirectSale));
    setModalOpen(true);
  };

  const handleSuggestNextSku = () => {
    const nextSku = suggestNextUniqueSku(products, undefined, editing?.id);
    setSku(nextSku);
  };

  const handleSuggestNextBarcode = () => {
    const nextBarcode = suggestNextUniqueBarcode(
      products,
      undefined,
      editing?.id
    );
    setBarcode(nextBarcode);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedSku = normalizeSku(sku);
    const cleanedBarcode = normalizeBarcode(barcode);
    if (!cleanedSku) {
      toast('Validation Error', 'SKU is required.', 'error');
      return;
    }
    if (!cleanedBarcode) {
      toast('Validation Error', 'Barcode is required.', 'error');
      return;
    }
    const skuDup = findDuplicateProductBySku(products, cleanedSku, editing?.id);
    if (skuDup) {
      toast(
        'Duplicate SKU',
        `SKU "${cleanedSku}" is already used by "${skuDup.name}" across branches.`,
        'error'
      );
      return;
    }
    const barcodeDup = findDuplicateProductByBarcode(
      products,
      cleanedBarcode,
      editing?.id
    );
    if (barcodeDup) {
      toast(
        'Duplicate Barcode',
        `Barcode "${cleanedBarcode}" is already used by "${barcodeDup.name}" (${barcodeDup.sku}) across branches.`,
        'error'
      );
      return;
    }

    setSaving(true);
    const payload = {
      sourceMaterialId:
        sourceMaterialId && sourceMaterialId !== '__existing__'
          ? sourceMaterialId
          : undefined,
      name: name.trim(),
      sku: cleanedSku,
      barcode: cleanedBarcode,
      categoryId,
      unit,
      variant,
      costPrice: Number(costPrice),
      sellingPrice: Number(sellingPrice),
      reorderLevel: Number(reorderLevel),
      currentQty: Number(currentQty),
      branchId,
      imageUrl: imageUrl || undefined,
      trackExpiry,
      isFinishedGood,
      allowDirectSale,
    };

    try {
      if (!isOnline && !editing) {
        const offlineId = `prod-off-${Date.now()}`;
        queueOfflineAction('CREATE_PRODUCT', {...payload, id: offlineId}, (prev) => ({
          ...prev,
          products: [
            {
              id: offlineId,
              name: payload.name,
              sku: payload.sku.toUpperCase(),
              barcode: payload.barcode,
              categoryId: payload.categoryId,
              unit: payload.unit,
              variant: payload.variant,
              costPrice: payload.costPrice,
              sellingPrice: payload.sellingPrice,
              reorderLevel: payload.reorderLevel,
              currentQty: payload.currentQty,
              branchStocks: {[payload.branchId]: payload.currentQty},
              imageUrl: payload.imageUrl,
              trackExpiry: payload.trackExpiry,
              isFinishedGood: payload.isFinishedGood,
              allowDirectSale: payload.allowDirectSale,
              status: 'ACTIVE',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              deletedAt: null,
            },
            ...prev.products,
          ],
        }));
        toast(
          'Saved Offline',
          `${name} queued locally and will sync when online.`,
          'warning'
        );
        setModalOpen(false);
        return;
      }

      if (editing) {
        await api.put(`/products/${editing.id}`, payload);
        toast('Product Updated', `${name} updated successfully.`, 'success');
      } else {
        await api.post('/products', payload);
        toast('Product Registered', `${name} added to inventory catalog.`, 'success');
      }
      setModalOpen(false);
      await refreshData();
    } catch (err) {
      toast('Save Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSoftDelete = async (p: Product) => {
    const ok = await confirm({
      title: 'Confirm Delete Product',
      message: `Are you sure you want to delete "${p.name}" (${p.sku})? Historical sales and audit trails will remain intact.`,
      confirmLabel: 'Confirm Delete',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/products/${p.id}`);
      toast('Product Deleted', `"${p.name}" moved to archive.`, 'success');
      await refreshData();
    } catch (err) {
      toast('Delete Failed', getErrorMessage(err), 'error');
    }
  };

  const handleExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const rows = await parseExcelOrCsvFile(file);
    setImportRows(rows);
  };

  const handleRunImport = async () => {
    if (importRows.length === 0) return;
    setSaving(true);
    try {
      const res = await api.post<{imported: number; skippedDuplicates?: number}>(
        '/products/import',
        {
          items: importRows,
          branchId: defaultBranchId,
        }
      );
      const skippedNote = res.data.skippedDuplicates
        ? ` (${res.data.skippedDuplicates} duplicate SKU/barcode rows skipped)`
        : '';
      toast(
        'Excel Import Complete',
        `Imported ${res.data.imported} new products into catalog.${skippedNote}`,
        'success'
      );
      setImportModalOpen(false);
      setImportRows([]);
      await refreshData();
    } catch (err) {
      toast('Import Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const exportRows = filtered.map((p) => ({
    sku: p.sku,
    barcode: p.barcode,
    name: p.name,
    category: categories.find((c) => c.id === p.categoryId)?.name || '—',
    variant: p.variant || '—',
    unit: p.unit,
    costPrice: p.costPrice,
    sellingPrice: p.sellingPrice,
    reorderLevel: p.reorderLevel,
    currentQty: getScopedQty(p),
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex-1 min-w-[260px]">
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{color: 'var(--brand-primary)'}}
          >
            Product Catalog & Barcode Registry
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            Sellable products prepared by recipes and direct-sale products selected from Available Raw Materials. Raw material stocks remain separated in Purchases &amp; Raw Materials.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {can('products', 'create') && (
            <>
              <button
                type="button"
                onClick={openCreate}
                style={{backgroundColor: 'var(--brand-btn)'}}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white hover:opacity-95 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add Product
              </button>
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-[var(--brand-primary)] bg-white dark:bg-slate-900 text-black dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Excel
              </button>
            </>
          )}
          <ExportToolbar
            filename="guansa-products"
            title="Product Catalog"
            columns={[
              {header: 'SKU', key: 'sku'},
              {header: 'Barcode', key: 'barcode'},
              {header: 'Name', key: 'name'},
              {header: 'Category', key: 'category'},
              {header: 'Unit', key: 'unit'},
              {header: 'Cost', key: 'costPrice'},
              {header: 'Selling', key: 'sellingPrice'},
              {header: 'Qty', key: 'currentQty'},
            ]}
            rows={exportRows}
          />
        </div>
      </div>

      {/* Filters: Search + Category + Branch + Stock Status Dropdown (Right Side) */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-black dark:text-white absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name, SKU, barcode, or variant..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
          />
        </div>
        <select
          aria-label="Filter by category"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
        >
          <option value="ALL">All Product Categories</option>
          {productCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <BranchFilterSelect
          value={branchFilter}
          onChange={setBranchFilter}
          ariaLabel="Filter product quantities by branch"
        />
        <select
          aria-label="Filter by stock status"
          value={stockFilter}
          onChange={(e) => setStockFilter(e.target.value as 'ALL' | 'LOW' | 'OUT')}
          className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white font-medium"
        >
          <option value="ALL">All Stock</option>
          <option value="LOW">Low Stock</option>
          <option value="OUT">Out of Stock</option>
        </select>
      </div>

      {/* Pagination Bar above table (right-aligned, hidden when 0 records) */}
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

      {/* Product Table */}
      <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
              <th className="py-3.5 px-4">Product</th>
              <th className="py-3.5 px-4">SKU / Barcode</th>
              <th className="py-3.5 px-4">Category</th>
              <th className="py-3.5 px-4 text-right">Cost ({currency})</th>
              <th className="py-3.5 px-4 text-right">Selling ({currency})</th>
              <th className="py-3.5 px-4 text-right">
                {branchFilter === 'ALL' ? 'Qty' : 'Branch Qty'}
              </th>
              <th className="py-3.5 px-4 text-right">Reorder</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm">
            {pagination.paginatedItems.map((p) => {
              const cat = categories.find((c) => c.id === p.categoryId);
              const qty = getScopedQty(p);
              const isOut = qty <= 0;
              const isLow = !isOut && qty <= p.reorderLevel;

              return (
                <tr
                  key={p.id}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                >
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="w-9 h-9 rounded-lg object-cover border border-[var(--brand-primary)] shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg border border-[var(--brand-primary)]/40 bg-white dark:bg-slate-800 flex items-center justify-center shrink-0">
                          <Package className="w-4 h-4" style={{color: 'var(--brand-primary)'}} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-black dark:text-white truncate">
                          {p.name}
                        </p>
                        <p className="text-[11px] text-black dark:text-white truncate">
                          {p.variant || 'Standard'} · {p.unit}
                          {p.allowDirectSale
                            ? ' · Direct POS Sale'
                            : p.isFinishedGood
                            ? ' · Recipe Menu Item'
                            : ' · Raw Material'}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-black dark:text-white">
                    <div>{p.sku}</div>
                    <div className="text-[11px] text-black dark:text-white">{p.barcode}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-black dark:text-white">
                    {cat?.name || '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-black dark:text-white">
                    {p.costPrice.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-black dark:text-white">
                    {p.sellingPrice.toLocaleString()}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono tabular-nums text-xs font-bold ${
                      isOut
                        ? 'text-red-600 dark:text-red-400'
                        : isLow
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {qty} {p.unit}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-black dark:text-white">
                    {p.reorderLevel}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setLabelProduct(p)}
                        className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="View Barcode & QR Label"
                      >
                        <QrCode className="w-4 h-4" />
                      </button>
                      {can('products', 'update') && (
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit product"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      )}
                      {can('products', 'delete') && (
                        <button
                          type="button"
                          onClick={() => void handleSoftDelete(p)}
                          className="p-1.5 rounded-lg text-black dark:text-white hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          title="Delete product"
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
                <td colSpan={8} className="py-10 text-center text-xs text-black dark:text-white">
                  No products found matching your search criteria.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Product Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Product — ${editing.name}` : 'Register New Product'}
        subtitle="Select Product Name from Available Raw Materials (cost inherited automatically), assign a Product Category, and set selling price."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Product Name (From Available Raw Materials)
              </label>
              <select
                required
                value={sourceMaterialId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSourceMaterialId(val);
                  if (val === '__existing__' && editing) {
                    setName(editing.name);
                    setUnit(editing.unit);
                    setCostPrice(String(editing.costPrice));
                    return;
                  }
                  const found = availableRawMaterials.find((r) => r.product.id === val)?.product;
                  if (found) {
                    setName(found.name);
                    setUnit(found.unit);
                    setCostPrice(String(found.costPrice));
                  }
                }}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                <option value="" disabled>
                  Select from Available Raw Materials...
                </option>
                {editing && sourceMaterialId === '__existing__' && (
                  <option value="__existing__">
                    {editing.name} (Recipe Menu Product · Cost: {editing.costPrice.toLocaleString()} {currency})
                  </option>
                )}
                {availableRawMaterials.some((r) => r.hasActiveAlloc) && (
                  <optgroup label="Active Raw Material Allocations">
                    {availableRawMaterials
                      .filter((r) => r.hasActiveAlloc)
                      .map((r) => (
                        <option key={r.product.id} value={r.product.id}>
                          {r.product.name} · Alloc Rem: {r.allocRem} {r.product.unit} · Cost:{' '}
                          {r.product.costPrice.toLocaleString()} {currency}
                        </option>
                      ))}
                  </optgroup>
                )}
                {availableRawMaterials.some((r) => !r.hasActiveAlloc) && (
                  <optgroup label="Warehouse Raw Materials">
                    {availableRawMaterials
                      .filter((r) => !r.hasActiveAlloc)
                      .map((r) => (
                        <option key={r.product.id} value={r.product.id}>
                          {r.product.name} · Stock: {r.storeQty} {r.product.unit} · Cost:{' '}
                          {r.product.costPrice.toLocaleString()} {currency}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
              {name && (
                <p className="text-[11px] font-mono text-black/80 dark:text-white/80 mt-1">
                  Auto-inherited Cost Price: {Number(costPrice || 0).toLocaleString()} {currency} / {unit}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Product Category
              </label>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                {productCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                {categoryId &&
                  !productCategories.some((c) => c.id === categoryId) && (
                    <option value={categoryId}>
                      {categories.find((c) => c.id === categoryId)?.name || categoryId}
                    </option>
                  )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                SKU (Globally Unique)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  className={`flex-1 px-3 py-2 text-sm font-mono rounded-xl border bg-white dark:bg-slate-800 text-black dark:text-white ${
                    duplicateSkuProduct
                      ? 'border-red-500'
                      : 'border-[var(--brand-primary)]'
                  }`}
                />
                <button
                  type="button"
                  onClick={handleSuggestNextSku}
                  className="px-3 py-2 text-xs rounded-xl border border-[var(--brand-primary)] text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Suggest next unique sequential SKU"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
              {duplicateSkuProduct && (
                <p className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                  Already used by "{duplicateSkuProduct.name}" across branches.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Barcode (EAN / Code128 — Globally Unique)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  className={`flex-1 px-3 py-2 text-sm font-mono rounded-xl border bg-white dark:bg-slate-800 text-black dark:text-white ${
                    duplicateBarcodeProduct
                      ? 'border-red-500'
                      : 'border-[var(--brand-primary)]'
                  }`}
                />
                <button
                  type="button"
                  onClick={handleSuggestNextBarcode}
                  className="px-3 py-2 text-xs rounded-xl border border-[var(--brand-primary)] text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Suggest next unique sequential barcode"
                >
                  <Barcode className="w-4 h-4" />
                </button>
              </div>
              {duplicateBarcodeProduct && (
                <p className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                  Already used by "{duplicateBarcodeProduct.name}" ({duplicateBarcodeProduct.sku}) across branches.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Unit
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                {['KG', 'Gram', 'Liter', 'ML', 'Cup', 'Piece', 'Bottle', 'Box', 'Pack'].map(
                  (u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Variant (Optional)
              </label>
              <input
                type="text"
                value={variant}
                onChange={(e) => setVariant(e.target.value)}
                placeholder="e.g. 500ml, Fine Granulated, Large"
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Selling Price ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Reorder Level
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            {!editing && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                    Opening Quantity
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={currentQty}
                    onChange={(e) => setCurrentQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                  />
                  <p className="text-[11px] opacity-75 text-black dark:text-white mt-1">
                    Leave 0 to await Inventory Officer receipt (Inventory &rarr; Receive Stock) before POS sales activate.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                    Initial Branch Store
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
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-black dark:text-white cursor-pointer">
              <input
                type="checkbox"
                checked={allowDirectSale}
                onChange={(e) => {
                  setAllowDirectSale(e.target.checked);
                  if (e.target.checked) setIsFinishedGood(true);
                }}
                className="rounded"
              />
              Direct POS Sale (No Recipe Needed, e.g. Packed Water — sellable after Inventory receives stock)
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-black dark:text-white cursor-pointer">
              <input
                type="checkbox"
                checked={trackExpiry}
                onChange={(e) => setTrackExpiry(e.target.checked)}
                className="rounded"
              />
              Track Batch & Expiry Dates
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-black dark:text-white cursor-pointer">
              <input
                type="checkbox"
                checked={isFinishedGood}
                onChange={(e) => setIsFinishedGood(e.target.checked)}
                className="rounded"
              />
              Finished / Menu Item (Recipe Eligible)
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Product Image (Optional)
            </label>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--brand-primary)] text-xs font-medium text-black dark:text-white cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                <ImagePlus className="w-4 h-4" />
                Upload Image
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>
              {imageUrl && (
                <img
                  src={imageUrl}
                  alt="Preview"
                  className="w-10 h-10 rounded-lg object-cover border border-[var(--brand-primary)]"
                />
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--brand-primary)]/30">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || Boolean(duplicateSkuProduct) || Boolean(duplicateBarcodeProduct)}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-5 py-2 text-sm font-semibold rounded-xl text-white hover:opacity-95 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Save Product' : 'Register Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Barcode & QR Code Label Modal */}
      <Modal
        open={Boolean(labelProduct)}
        onClose={() => setLabelProduct(null)}
        title="Product Barcode & QR Code Label"
        subtitle={labelProduct ? `${labelProduct.name} · ${labelProduct.sku}` : ''}
        size="sm"
      >
        {labelProduct && (
          <div className="space-y-4 text-center">
            <div className="p-4 rounded-xl border border-[var(--brand-primary)] bg-white text-black space-y-3">
              <p className="text-sm font-bold text-black">{labelProduct.name}</p>
              <p className="text-xs text-black">
                SKU: {labelProduct.sku} · {labelProduct.sellingPrice.toLocaleString()} {currency} / {labelProduct.unit}
              </p>
              <div className="flex justify-center">
                <BarcodeSvg value={labelProduct.barcode} />
              </div>
              <div className="flex justify-center">
                <QrCodeImg
                  value={JSON.stringify({
                    sku: labelProduct.sku,
                    barcode: labelProduct.barcode,
                    name: labelProduct.name,
                    price: labelProduct.sellingPrice,
                  })}
                  size={104}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => handlePrintSingleLabel(labelProduct)}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white rounded-xl"
            >
              <Printer className="w-4 h-4" /> Print Label
            </button>
          </div>
        )}
      </Modal>

      {/* Isolated Single Barcode & QR Label Print Document */}
      {printingLabelProduct &&
        createPortal(
          <div className="print-only-doc hidden print:block max-w-sm mx-auto text-black bg-white p-6">
            <div className="p-4 rounded-xl border-2 border-[#0787F5] space-y-3 text-center">
              <p className="text-base font-bold text-black">{printingLabelProduct.name}</p>
              <p className="text-xs text-black font-mono">
                SKU: {printingLabelProduct.sku} ·{' '}
                {printingLabelProduct.sellingPrice.toLocaleString()} {currency} /{' '}
                {printingLabelProduct.unit}
              </p>
              <div className="flex justify-center">
                <BarcodeSvg value={printingLabelProduct.barcode} />
              </div>
              <div className="flex justify-center">
                <QrCodeImg
                  value={JSON.stringify({
                    sku: printingLabelProduct.sku,
                    barcode: printingLabelProduct.barcode,
                    name: printingLabelProduct.name,
                    price: printingLabelProduct.sellingPrice,
                  })}
                  size={112}
                />
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Excel Bulk Import Modal */}
      <Modal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        title="Import Products via Excel / CSV"
        subtitle="Upload an .xlsx or .csv file with columns: name, sku, barcode (optional, sequential unique auto-assigned), category, unit, costPrice, sellingPrice, reorderLevel, currentQty."
        size="md"
      >
        <div className="space-y-4">
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleExcelFile}
            className="block w-full text-xs text-black dark:text-white file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border file:border-[var(--brand-primary)] file:text-xs file:font-semibold file:bg-white dark:file:bg-slate-800 file:text-black dark:file:text-white"
          />
          {importRows.length > 0 && (
            <div className="p-3 rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-xs text-black dark:text-white">
              Parsed <strong>{importRows.length}</strong> product rows ready for import.
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setImportModalOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importRows.length === 0 || saving}
              onClick={handleRunImport}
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
