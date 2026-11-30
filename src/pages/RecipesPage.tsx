import React, {useEffect, useMemo, useState} from 'react';
import {ChefHat, Edit2, Play, Plus, Search, Trash2, X} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, getErrorMessage} from '../lib/api.ts';
import type {Recipe, RecipeIngredient} from '../types/index.ts';
import {
  BranchFilterSelect,
  hasProductInBranch,
  useBranchFilter,
} from '../components/ui/BranchFilterSelect.tsx';
import {Modal} from '../components/ui/Modal.tsx';
import {
  TablePaginationBar,
  useTablePagination,
} from '../components/ui/TablePagination.tsx';

export const RecipesPage: React.FC = () => {
  const {user, data, can, canSpecial, allowedBranches, hasAllBranches, refreshData} =
    useAuth();
  const {toast, confirm} = useToast();
  const {branchFilter, setBranchFilter, effectiveAllowedBranchIds} = useBranchFilter();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Recipe | null>(null);
  const [produceRecipe, setProduceRecipe] = useState<Recipe | null>(null);
  const [saving, setSaving] = useState(false);

  // Recipe form
  const [name, setName] = useState('');
  const [finishedProductId, setFinishedProductId] = useState('');
  const [productCategoryId, setProductCategoryId] = useState('');
  const [outputYieldQty, setOutputYieldQty] = useState('10');
  const [outputUnit, setOutputUnit] = useState('Cup');
  const [notes, setNotes] = useState('');
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>([]);
  const [applyAllBranches, setApplyAllBranches] = useState(true);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [initialBatches, setInitialBatches] = useState('0');
  const [initialBranchId, setInitialBranchId] = useState('');
  const [sellingPriceInput, setSellingPriceInput] = useState('0');
  const [sellingPriceManual, setSellingPriceManual] = useState(false);

  // Production modal
  const [batchesCount, setBatchesCount] = useState('1');
  const [prodBranchId, setProdBranchId] = useState('');
  const [manualOverride, setManualOverride] = useState(false);

  const recipes = data?.recipes || [];
  const products = data?.products || [];
  const categories = data?.categories || [];
  const branches = data?.branches || [];
  const allocations = data?.allocations || [];
  const currency = data?.config?.company?.currency || 'ETB';

  const productCategories = useMemo(() => {
    const list = categories.filter((c) => c.categoryType !== 'RAW_MATERIAL');
    return list.length > 0 ? list : categories;
  }, [categories]);

  const rawMaterialProducts = useMemo(() => {
    const raw = products.filter((p) => !p.isFinishedGood && !p.deletedAt);
    return raw.length > 0 ? raw : products;
  }, [products]);

  const getCategoryName = (categoryId?: string) =>
    categories.find((c) => c.id === categoryId)?.name || 'Uncategorized';

  const canProduce = can('recipes', 'update') || can('recipes', 'create');

  const scopedQty = (p: (typeof products)[number]) => {
    if (branchFilter !== 'ALL') return p.branchStocks?.[branchFilter] ?? 0;
    if (hasAllBranches) return p.currentQty;
    return allowedBranches.reduce((sum, b) => sum + (p.branchStocks?.[b.id] ?? 0), 0);
  };

  const getScopedAllocationStats = (p: (typeof products)[number]) => {
    const active = allocations.filter((a) => {
      if (a.status !== 'ACTIVE' || a.productId !== p.id) return false;
      if (!hasProductInBranch(p, a.branchId)) return false;
      if (branchFilter !== 'ALL') return a.branchId === branchFilter;
      return hasAllBranches || effectiveAllowedBranchIds.has(a.branchId);
    });
    return {
      count: active.length,
      codes: active.map((a) => a.allocationCode),
      approvedQty: Number(active.reduce((s, a) => s + a.allocatedQty, 0).toFixed(4)),
      usedQty: Number(active.reduce((s, a) => s + a.usedQty, 0).toFixed(4)),
      remainingQty: Number(active.reduce((s, a) => s + a.remainingQty, 0).toFixed(4)),
    };
  };

  const scopedAllocatedQty = (p: (typeof products)[number]) =>
    getScopedAllocationStats(p).remainingQty;

  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes.filter((r) => {
      const rBranches = r.branchIds || [];
      if (branchFilter !== 'ALL') {
        if (rBranches.length > 0 && !rBranches.includes(branchFilter)) return false;
      } else if (!hasAllBranches) {
        if (rBranches.length > 0 && !rBranches.some((id) => effectiveAllowedBranchIds.has(id))) {
          return false;
        }
      }
      if (!q) return true;
      const finished = products.find((p) => p.id === r.finishedProductId);
      return (
        r.name.toLowerCase().includes(q) ||
        (finished?.name || '').toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q)
      );
    });
  }, [recipes, branchFilter, hasAllBranches, effectiveAllowedBranchIds, search, products]);

  const pagination = useTablePagination(filteredRecipes);

  const modalIngredientStats = useMemo(() => {
    const yieldNum = Math.max(0.0001, Number(outputYieldQty) || 0);
    let batchCost = 0;
    const rows = ingredients.map((ing) => {
      const p = products.find((x) => x.id === ing.ingredientId);
      const unitCost = Number(p?.costPrice || 0);
      const qty = Number(ing.quantity || 0);
      const lineCost = Number((qty * unitCost).toFixed(2));
      batchCost += lineCost;
      return {
        ingredientId: ing.ingredientId,
        name: p?.name || ing.ingredientId,
        unitCost,
        lineCost,
      };
    });
    batchCost = Number(batchCost.toFixed(2));
    const unitCost = Number((batchCost / yieldNum).toFixed(2));
    return {batchCost, unitCost, yieldNum, rows};
  }, [ingredients, products, outputYieldQty]);

  useEffect(() => {
    if (modalOpen && !editing && !sellingPriceManual) {
      setSellingPriceInput(
        modalIngredientStats.unitCost > 0
          ? modalIngredientStats.unitCost.toFixed(2)
          : '0'
      );
    }
  }, [modalOpen, editing, sellingPriceManual, modalIngredientStats.unitCost]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setFinishedProductId('');
    setProductCategoryId(productCategories[0]?.id || 'cat-food');
    setOutputYieldQty('10');
    setOutputUnit('Cup');
    setNotes('');
    if (branchFilter !== 'ALL') {
      setApplyAllBranches(false);
      setSelectedBranchIds([branchFilter]);
    } else if (!hasAllBranches && allowedBranches.length > 0) {
      setApplyAllBranches(false);
      setSelectedBranchIds(allowedBranches.map((b) => b.id));
    } else {
      setApplyAllBranches(true);
      setSelectedBranchIds([]);
    }
    const defaultBr =
      (branchFilter !== 'ALL' ? branchFilter : '') ||
      allowedBranches.find((b) => b.id === user?.branchId)?.id ||
      allowedBranches[0]?.id ||
      '';
    setInitialBatches('0');
    setInitialBranchId(defaultBr);
    setSellingPriceManual(false);
    setSellingPriceInput('0');
    setIngredients([
      {
        ingredientId: rawMaterialProducts[0]?.id || '',
        quantity: 1,
        unit: rawMaterialProducts[0]?.unit || 'KG',
      },
    ]);
    setModalOpen(true);
  };

  const openEdit = (r: Recipe) => {
    const finished = products.find((p) => p.id === r.finishedProductId);
    setEditing(r);
    setName(r.name);
    setFinishedProductId(r.finishedProductId);
    setProductCategoryId(
      finished?.categoryId || productCategories[0]?.id || 'cat-food'
    );
    setOutputYieldQty(String(r.outputYieldQty));
    setOutputUnit(r.outputUnit);
    setNotes(r.notes);
    const hasSpecific = Array.isArray(r.branchIds) && r.branchIds.length > 0;
    setApplyAllBranches(!hasSpecific);
    setSelectedBranchIds(hasSpecific ? [...(r.branchIds || [])] : []);
    setInitialBatches('0');
    setIngredients(r.ingredients.map((i) => ({...i})));
    let fallbackBatch = 0;
    for (const ing of r.ingredients) {
      const p = products.find((x) => x.id === ing.ingredientId);
      if (p) fallbackBatch += ing.quantity * p.costPrice;
    }
    const fallbackUnit = r.outputYieldQty > 0 ? fallbackBatch / r.outputYieldQty : 0;
    const initialSp =
      r.sellingPrice ?? finished?.sellingPrice ?? Number(fallbackUnit.toFixed(2));
    setSellingPriceManual(true);
    setSellingPriceInput(String(initialSp));
    setModalOpen(true);
  };

  const toggleRecipeBranch = (bId: string) => {
    setSelectedBranchIds((prev) =>
      prev.includes(bId) ? prev.filter((id) => id !== bId) : [...prev, bId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyAllBranches && selectedBranchIds.length === 0) {
      toast('Branch Required', 'Select at least one branch or choose Apply to All Branches.', 'warning');
      return;
    }
    const trimmedPrice = sellingPriceInput.trim();
    const parsedSellingPrice = Number(trimmedPrice);
    if (!trimmedPrice || !Number.isFinite(parsedSellingPrice) || parsedSellingPrice < 0) {
      toast(
        'Selling Price Required',
        'Enter a valid manual selling price (0 or higher), or click "Use Cost Price".',
        'warning'
      );
      return;
    }
    setSaving(true);
    try {
      const initBatchNum = !editing && canProduce ? Number(initialBatches || 0) : 0;
      const validInitialBranches = applyAllBranches
        ? allowedBranches
        : allowedBranches.filter((b) => selectedBranchIds.includes(b.id));
      const resolvedInitialBranchId =
        validInitialBranches.find((b) => b.id === initialBranchId)?.id ||
        validInitialBranches[0]?.id ||
        '';
      const payload = {
        name,
        ...(editing && finishedProductId ? {finishedProductId} : {}),
        categoryId: productCategoryId,
        outputYieldQty: Number(outputYieldQty),
        outputUnit,
        ingredients,
        notes,
        sellingPrice: Number(parsedSellingPrice.toFixed(2)),
        branchIds: applyAllBranches ? [] : selectedBranchIds,
        ...(initBatchNum > 0
          ? {
              initialBatches: initBatchNum,
              initialBranchId: resolvedInitialBranchId,
            }
          : {}),
      };
      if (editing) {
        await api.put(`/recipes/${editing.id}`, payload);
        toast('Recipe Updated', `"${name}" updated successfully.`, 'success');
      } else {
        await api.post('/recipes', payload);
        toast(
          'Recipe Created',
          initBatchNum > 0
            ? `"${name}" configured and ${initBatchNum} initial batch(es) prepared into Products.`
            : `"${name}" configured and added to Products for preparation & POS sales.`,
          'success'
        );
      }
      setModalOpen(false);
      await refreshData();
    } catch (err) {
      toast('Save Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSoftDelete = async (r: Recipe) => {
    const ok = await confirm({
      title: 'Confirm Delete Recipe',
      message: `Are you sure you want to delete "${r.name}"? Future sales of the linked item will no longer deduct ingredients automatically.`,
      confirmLabel: 'Confirm Delete',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/recipes/${r.id}`);
      toast('Recipe Deleted', `"${r.name}" moved to archive.`, 'success');
      await refreshData();
    } catch (err) {
      toast('Delete Failed', getErrorMessage(err), 'error');
    }
  };

  const handleProduce = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!produceRecipe) return;
    setSaving(true);
    try {
      const res = await api.post<{producedUnits: number; reference: string}>(
        `/recipes/${produceRecipe.id}/produce`,
        {
          batchesCount: Number(batchesCount),
          branchId:
            prodBranchId ||
            allowedBranches.find((b) => b.id === user?.branchId)?.id ||
            allowedBranches[0]?.id,
          manualOverride,
        }
      );
      toast(
        'Production Batch Recorded',
        `Produced ${res.data.producedUnits} ${produceRecipe.outputUnit} (${res.data.reference}).`,
        'success'
      );
      setProduceRecipe(null);
      await refreshData();
    } catch (err) {
      toast('Production Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const computeRecipeMetrics = (r: Recipe) => {
    let batchCost = 0;
    let maxBatches = Infinity;
    for (const ing of r.ingredients) {
      const p = products.find((x) => x.id === ing.ingredientId);
      if (!p) continue;
      batchCost += ing.quantity * p.costPrice;
      const availQty = scopedQty(p) + scopedAllocatedQty(p);
      const possibleBatches = ing.quantity > 0 ? availQty / ing.quantity : 0;
      if (possibleBatches < maxBatches) maxBatches = possibleBatches;
    }
    const maxYield =
      maxBatches === Infinity ? 0 : Math.floor(maxBatches * r.outputYieldQty);
    const unitCost = r.outputYieldQty > 0 ? batchCost / r.outputYieldQty : 0;
    const finished = products.find((p) => p.id === r.finishedProductId);
    const effectiveSellingPrice =
      r.sellingPrice ?? finished?.sellingPrice ?? Number(unitCost.toFixed(2));
    const unitProfit = Number((effectiveSellingPrice - unitCost).toFixed(2));
    const margin =
      effectiveSellingPrice > 0
        ? ((effectiveSellingPrice - unitCost) / effectiveSellingPrice) * 100
        : 0;
    return {
      batchCost,
      unitCost,
      maxYield,
      margin,
      finished,
      effectiveSellingPrice,
      unitProfit,
    };
  };

  const formatRecipeBranches = (r: Recipe) => {
    if (!r.branchIds || r.branchIds.length === 0) return 'All Branches';
    return r.branchIds
      .map((id) => branches.find((b) => b.id === id)?.name || id)
      .join(', ');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{color: 'var(--brand-primary)'}}
          >
            Recipe & Production Consumption
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            Configure recipes to deduct raw materials from Available Raw Material into Products stock. POS sales sell recipe-configured products directly from Products.
          </p>
        </div>
        {can('recipes', 'create') && (
          <button
            type="button"
            onClick={openCreate}
            style={{backgroundColor: 'var(--brand-btn)'}}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white hover:opacity-95 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Create Recipe
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 text-black dark:text-white absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search recipes or output product..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
          />
        </div>
        <BranchFilterSelect value={branchFilter} onChange={setBranchFilter} />
      </div>

      {/* Pagination Bar above grid */}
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

      {/* Recipe Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {pagination.paginatedItems.map((r) => {
          const {
            batchCost,
            unitCost,
            maxYield,
            margin,
            finished,
            effectiveSellingPrice,
            unitProfit,
          } = computeRecipeMetrics(r);
          const produceBranches =
            r.branchIds && r.branchIds.length > 0
              ? allowedBranches.filter((b) => r.branchIds!.includes(b.id))
              : allowedBranches;

          return (
            <div
              key={r.id}
              className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className="p-2.5 rounded-xl shrink-0"
                      style={{
                        backgroundColor: 'var(--brand-primary-soft)',
                        color: 'var(--brand-primary)',
                      }}
                    >
                      <ChefHat className="w-5 h-5" />
                    </div>
                    <div>
                      <h3
                        className="text-base font-bold"
                        style={{color: 'var(--brand-primary)'}}
                      >
                        {r.name}
                      </h3>
                      <p className="text-xs text-black dark:text-white mt-0.5">
                        Product: <strong className="text-black dark:text-white">{finished?.name || r.finishedProductId}</strong> ·{' '}
                        SKU / Barcode: <span className="font-mono">{finished?.sku || '—'} / {finished?.barcode || '—'}</span> ·{' '}
                        Category: <span className="font-medium">{getCategoryName(finished?.categoryId)}</span>
                      </p>
                      <p className="text-[11px] text-black dark:text-white mt-0.5 font-mono">
                        In Products: <strong>{finished ? scopedQty(finished) : 0} {finished?.unit || r.outputUnit}</strong> ·{' '}
                        Sell Price: <strong>{effectiveSellingPrice.toLocaleString()} {currency}</strong> ·{' '}
                        Yield: {r.outputYieldQty} {r.outputUnit} · Scope: {formatRecipeBranches(r)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {canProduce && produceBranches.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setProduceRecipe(r);
                          setBatchesCount('1');
                          setProdBranchId(
                            (branchFilter !== 'ALL' &&
                            produceBranches.some((b) => b.id === branchFilter)
                              ? branchFilter
                              : '') ||
                              produceBranches.find((b) => b.id === user?.branchId)?.id ||
                              produceBranches[0]?.id ||
                              ''
                          );
                          setManualOverride(false);
                        }}
                        style={{backgroundColor: 'var(--brand-btn)'}}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg text-white hover:opacity-95"
                        title="Prepare product batch from raw materials into Products"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Prepare
                      </button>
                    )}
                    {can('recipes', 'update') && (
                      <button
                        type="button"
                        onClick={() => openEdit(r)}
                        className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Edit recipe"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    )}
                    {can('recipes', 'delete') && (
                      <button
                        type="button"
                        onClick={() => void handleSoftDelete(r)}
                        className="p-1.5 rounded-lg text-black dark:text-white hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        title="Delete recipe"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Ingredients Table */}
                <div className="mt-4 rounded-xl border border-[var(--brand-primary)]/40 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--brand-primary)]/30 bg-white dark:bg-slate-900 text-black dark:text-white">
                      <tr>
                        <th className="py-2 px-3">Raw Material &amp; ID</th>
                        <th className="py-2 px-3">SKU / Barcode</th>
                        <th className="py-2 px-3">Category</th>
                        <th className="py-2 px-3 text-right">Per Batch</th>
                        <th className="py-2 px-3 text-right">Per {r.outputUnit}</th>
                        <th className="py-2 px-3 text-right">Approved / Used / Rem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--brand-primary)]/20 text-black dark:text-white">
                      {r.ingredients.map((ing, idx) => {
                        const p = products.find((x) => x.id === ing.ingredientId);
                        const perUnit = ing.quantity / r.outputYieldQty;
                        const storeAvail = p ? scopedQty(p) : 0;
                        const allocStats = p
                          ? getScopedAllocationStats(p)
                          : {count: 0, codes: [], approvedQty: 0, usedQty: 0, remainingQty: 0};
                        return (
                          <tr key={idx}>
                            <td className="py-2 px-3">
                              <div className="font-medium text-black dark:text-white">
                                {p?.name || ing.ingredientId}
                              </div>
                              <div className="text-[10.5px] font-mono text-black/80 dark:text-white/80">
                                {allocStats.codes.length > 0
                                  ? allocStats.codes.join(', ')
                                  : p?.id || ing.ingredientId}
                              </div>
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px]">
                              <div>{p?.sku || '—'}</div>
                              <div className="text-[10.5px] text-black/80 dark:text-white/80">
                                {p?.barcode || '—'}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-[11px]">
                              {getCategoryName(p?.categoryId)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {ing.quantity} {ing.unit}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {perUnit.toFixed(3)} {ing.unit}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {allocStats.count > 0 ? (
                                <div className="text-[11px] font-semibold text-[#0787F5]">
                                  App: {allocStats.approvedQty} · Used: {allocStats.usedQty} · Rem:{' '}
                                  {allocStats.remainingQty} {p?.unit}
                                </div>
                              ) : (
                                <div className="text-[11px] text-black/70 dark:text-white/70">
                                  No active alloc
                                </div>
                              )}
                              <div className="text-[10.5px] font-semibold">
                                Store: {storeAvail} {p?.unit}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {r.notes && (
                  <p className="mt-3 text-xs text-black dark:text-white">{r.notes}</p>
                )}
              </div>

              {/* Production Capacity & Cost Strip */}
              <div className="pt-3 border-t border-[var(--brand-primary)]/30 grid grid-cols-3 gap-3 text-xs">
                <div>
                  <p className="text-black dark:text-white">Remaining Capacity</p>
                  <p
                    className="font-mono font-bold text-sm mt-0.5 tabular-nums"
                    style={{color: 'var(--brand-primary)'}}
                  >
                    {maxYield} {r.outputUnit}s
                  </p>
                </div>
                <div>
                  <p className="text-black dark:text-white">Cost / {r.outputUnit}</p>
                  <p className="font-mono font-semibold text-sm mt-0.5 tabular-nums text-black dark:text-white">
                    {unitCost.toFixed(2)} {currency}
                  </p>
                </div>
                <div>
                  <p className="text-black dark:text-white">Profit / Loss ({r.outputUnit})</p>
                  <p
                    className={`font-mono font-semibold text-sm mt-0.5 tabular-nums ${
                      unitProfit < -0.005
                        ? 'text-red-600 dark:text-red-400'
                        : unitProfit > 0.005
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-black dark:text-white'
                    }`}
                  >
                    {unitProfit > 0.005
                      ? `+${unitProfit.toFixed(2)} Profit (${margin.toFixed(1)}%)`
                      : unitProfit < -0.005
                      ? `${unitProfit.toFixed(2)} Loss`
                      : '0.00 Break-Even'}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredRecipes.length === 0 && (
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-10 text-center text-xs text-black dark:text-white">
          No recipes found for the selected branch or search query.
        </div>
      )}

      {/* Create / Edit Recipe Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Recipe — ${editing.name}` : 'Create New Recipe'}
        subtitle="Enter Recipe & Product Name manually, pick a Product Category, and link raw material ingredients to auto-register into Products."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Recipe Title &amp; Finished Product Name (Manual Entry)
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Classic Margherita Pizza, Fresh Mango Juice, Beef Burger"
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Product Category
              </label>
              <select
                required
                value={productCategoryId}
                onChange={(e) => setProductCategoryId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                {productCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                {productCategoryId &&
                  !productCategories.some((c) => c.id === productCategoryId) && (
                    <option value={productCategoryId}>
                      {getCategoryName(productCategoryId)}
                    </option>
                  )}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Yield Quantity
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.1"
                  required
                  value={outputYieldQty}
                  onChange={(e) => setOutputYieldQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Yield Unit
                </label>
                <input
                  type="text"
                  required
                  value={outputUnit}
                  onChange={(e) => setOutputUnit(e.target.value)}
                  placeholder="Cup, Plate, Piece"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Optional Branch Applicability */}
          <div className="rounded-xl border border-[var(--brand-primary)]/60 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-black dark:text-white">
                Branch Applicability (Optional)
              </span>
              {hasAllBranches && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-black dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyAllBranches}
                    onChange={(e) => setApplyAllBranches(e.target.checked)}
                  />
                  Apply to All Branches
                </label>
              )}
            </div>
            {!applyAllBranches && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {allowedBranches.map((b) => (
                  <label
                    key={b.id}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--brand-primary)]/40 text-xs text-black dark:text-white cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <input
                      type="checkbox"
                      checked={selectedBranchIds.includes(b.id)}
                      onChange={() => toggleRecipeBranch(b.id)}
                    />
                    <span className="truncate font-medium">{b.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-black dark:text-white">
                Raw Material Ingredients
              </label>
              <button
                type="button"
                onClick={() =>
                  setIngredients((prev) => [
                    ...prev,
                    {
                      ingredientId: rawMaterialProducts[0]?.id || '',
                      quantity: 1,
                      unit: rawMaterialProducts[0]?.unit || 'KG',
                    },
                  ])
                }
                className="text-xs font-semibold hover:underline"
                style={{color: 'var(--brand-primary)'}}
              >
                + Add Ingredient
              </button>
            </div>
            {ingredients.length > 0 && (
              <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-semibold text-black dark:text-white">
                <span className="col-span-6">Raw Material</span>
                <span className="col-span-3">Quantity</span>
                <span className="col-span-2">Unit</span>
                <span className="col-span-1 text-center">Action</span>
              </div>
            )}
            {ingredients.map((ing, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={ing.ingredientId}
                  onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    setIngredients((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? {
                              ...row,
                              ingredientId: e.target.value,
                              unit: p?.unit || row.unit,
                            }
                          : row
                      )
                    );
                  }}
                  className="col-span-6 px-3 py-2 text-xs rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                >
                  {rawMaterialProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku} · {p.costPrice.toLocaleString()} {currency}/{p.unit})
                    </option>
                  ))}
                  {ing.ingredientId &&
                    !rawMaterialProducts.some((p) => p.id === ing.ingredientId) &&
                    (() => {
                      const existingIng = products.find((x) => x.id === ing.ingredientId);
                      return (
                        <option value={ing.ingredientId}>
                          {existingIng ? `${existingIng.name} (${existingIng.sku})` : ing.ingredientId}
                        </option>
                      );
                    })()}
                </select>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={ing.quantity}
                  onChange={(e) =>
                    setIngredients((prev) =>
                      prev.map((row, i) =>
                        i === idx ? {...row, quantity: Number(e.target.value)} : row
                      )
                    )
                  }
                  className="col-span-3 px-3 py-2 text-xs font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                />
                <span className="col-span-2 text-xs font-mono text-black dark:text-white">
                  {ing.unit}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setIngredients((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="col-span-1 p-1.5 text-black dark:text-white hover:text-red-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Calculated Ingredient Cost & Editable Selling Price with Live Profit/Loss */}
          <div className="rounded-xl border border-[var(--brand-primary)] bg-slate-50/70 dark:bg-slate-800/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--brand-primary)]/20 pb-2.5">
              <div>
                <p className="text-xs font-bold text-black dark:text-white">
                  Calculated Selling Cost (From Ingredient Purchase Costs)
                </p>
                <p className="text-[11px] font-mono tabular-nums text-black/80 dark:text-white/80">
                  Batch Cost: {modalIngredientStats.batchCost.toLocaleString()} {currency} · Suggested Cost / {outputUnit}:{' '}
                  <strong>
                    {modalIngredientStats.unitCost.toFixed(2)} {currency}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSellingPriceManual(false);
                  setSellingPriceInput(
                    modalIngredientStats.unitCost > 0
                      ? modalIngredientStats.unitCost.toFixed(2)
                      : '0'
                  );
                }}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[var(--brand-primary)] text-black dark:text-white hover:bg-white dark:hover:bg-slate-700 whitespace-nowrap"
              >
                Use Cost Price ({modalIngredientStats.unitCost.toFixed(2)})
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Selling Price ({currency} / {outputUnit}) — Increase, Reduce, or Clear
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={sellingPriceInput}
                  onChange={(e) => {
                    setSellingPriceManual(true);
                    setSellingPriceInput(e.target.value);
                  }}
                  placeholder={`Suggested: ${modalIngredientStats.unitCost.toFixed(2)}`}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 text-black dark:text-white"
                />
              </div>

              {(() => {
                const raw = sellingPriceInput.trim();
                const parsed = Number(raw);
                if (!raw || !Number.isFinite(parsed) || parsed < 0) {
                  return (
                    <div className="rounded-xl border border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30 px-3 py-2 text-xs font-medium text-amber-900 dark:text-amber-200">
                      Price cleared — enter a manual selling price to view Profit / Loss (Calculated Cost: {modalIngredientStats.unitCost.toFixed(2)} {currency}).
                    </div>
                  );
                }
                const unitDiff = Number((parsed - modalIngredientStats.unitCost).toFixed(2));
                const batchDiff = Number((unitDiff * modalIngredientStats.yieldNum).toFixed(2));
                const marginPct = parsed > 0 ? (unitDiff / parsed) * 100 : 0;
                if (unitDiff > 0.005) {
                  return (
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30 px-3 py-2 text-xs font-mono tabular-nums text-emerald-900 dark:text-emerald-200">
                      <div className="font-bold">
                        Profit: +{unitDiff.toFixed(2)} {currency} / {outputUnit}
                      </div>
                      <div className="text-[11px]">
                        Batch: +{batchDiff.toFixed(2)} {currency} · {marginPct.toFixed(1)}% margin
                      </div>
                    </div>
                  );
                }
                if (unitDiff < -0.005) {
                  return (
                    <div className="rounded-xl border border-red-300 bg-red-50/70 dark:border-red-800 dark:bg-red-950/30 px-3 py-2 text-xs font-mono tabular-nums text-red-900 dark:text-red-200">
                      <div className="font-bold">
                        Loss: {unitDiff.toFixed(2)} {currency} / {outputUnit}
                      </div>
                      <div className="text-[11px]">
                        Batch: {batchDiff.toFixed(2)} {currency} (below ingredient cost)
                      </div>
                    </div>
                  );
                }
                return (
                  <div className="rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900 px-3 py-2 text-xs font-mono tabular-nums text-black dark:text-white">
                    <div className="font-bold">Break-Even: 0.00 {currency}</div>
                    <div className="text-[11px] opacity-80">Selling at exact ingredient cost</div>
                  </div>
                );
              })()}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Production Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>

          {!editing && canProduce && (
            <div className="rounded-xl border border-[var(--brand-primary)]/50 bg-[var(--brand-primary)]/5 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Prepare Initial Batches Now (Optional)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={initialBatches}
                  onChange={(e) => setInitialBatches(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                />
                <p className="text-[11px] text-black dark:text-white mt-1">
                  Leave 0 to configure only. Values &gt; 0 immediately deduct Available Raw Material and add produced units to Products.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Target Branch for Initial Preparation
                </label>
                {(() => {
                  const initOpts = applyAllBranches
                    ? allowedBranches
                    : allowedBranches.filter((b) => selectedBranchIds.includes(b.id));
                  const effectiveVal =
                    initOpts.find((b) => b.id === initialBranchId)?.id || initOpts[0]?.id || '';
                  return (
                    <select
                      value={effectiveVal}
                      onChange={(e) => setInitialBranchId(e.target.value)}
                      disabled={initOpts.length <= 1}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white disabled:opacity-75"
                    >
                      {initOpts.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  );
                })()}
              </div>
            </div>
          )}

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
              disabled={saving}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-5 py-2 text-sm font-semibold rounded-xl text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Save Recipe' : 'Create Recipe'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Manual Production / Prepare Recipe Batch Modal */}
      <Modal
        open={Boolean(produceRecipe)}
        onClose={() => setProduceRecipe(null)}
        title="Prepare Recipe Batch into Products"
        subtitle={produceRecipe?.name}
        size="md"
      >
        {produceRecipe && (() => {
          const finished = products.find((p) => p.id === produceRecipe.finishedProductId);
          const batchNum = Math.max(0, Number(batchesCount || 0));
          const producedUnits = Number((produceRecipe.outputYieldQty * batchNum).toFixed(4));
          const currentProdStock = finished?.branchStocks?.[prodBranchId] ?? 0;
          const afterProdStock = Number((currentProdStock + producedUnits).toFixed(4));
          return (
            <form onSubmit={handleProduce} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Number of Batches (1 batch = {produceRecipe.outputYieldQty}{' '}
                  {produceRecipe.outputUnit})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={batchesCount}
                  onChange={(e) => setBatchesCount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                />
                {batchNum > 0 && (
                  <div className="mt-2.5 p-3 rounded-xl border border-[var(--brand-primary)]/40 bg-slate-50 dark:bg-slate-800/60 text-xs text-black dark:text-white space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--brand-primary)]/20 pb-2">
                      <div>
                        <p className="font-bold" style={{color: 'var(--brand-primary)'}}>
                          Finished Product: {finished?.name || produceRecipe.finishedProductId}
                        </p>
                        <p className="text-[11px] font-mono">
                          SKU: {finished?.sku || '—'} · Barcode: {finished?.barcode || '—'} ·{' '}
                          {getCategoryName(finished?.categoryId)}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        Products Stock: {currentProdStock} → {afterProdStock} {produceRecipe.outputUnit} (+{producedUnits})
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold">
                      Raw Materials Deducted (Available Raw Material First, Store Fallback):
                    </p>
                    {produceRecipe.ingredients.map((ing, idx) => {
                      const p = products.find((x) => x.id === ing.ingredientId);
                      const needed = Number((ing.quantity * batchNum).toFixed(4));
                      const activeAllocs = allocations.filter(
                        (a) =>
                          a.status === 'ACTIVE' &&
                          a.productId === ing.ingredientId &&
                          a.branchId === prodBranchId
                      );
                      const approvedSum = Number(
                        activeAllocs.reduce((s, a) => s + a.allocatedQty, 0).toFixed(4)
                      );
                      const usedSum = Number(
                        activeAllocs.reduce((s, a) => s + a.usedQty, 0).toFixed(4)
                      );
                      const allocRem = Number(
                        activeAllocs.reduce((s, a) => s + a.remainingQty, 0).toFixed(4)
                      );
                      const storeAvail = p?.branchStocks?.[prodBranchId] ?? 0;
                      const totalAvail = Number((allocRem + storeAvail).toFixed(4));
                      const short = !manualOverride && totalAvail + 0.0001 < needed;
                      const allocRemAfter = Math.max(0, Number((allocRem - needed).toFixed(4)));
                      const allocCodes = activeAllocs.map((a) => a.allocationCode).join(', ');
                      return (
                        <div key={idx} className="space-y-0.5 text-[11px] border-t border-[var(--brand-primary)]/10 pt-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold">
                              {p?.name || ing.ingredientId}{' '}
                              <span className="font-mono font-normal">
                                ({allocCodes || p?.id || ing.ingredientId})
                              </span>
                            </span>
                            <span
                              className={
                                short
                                  ? 'text-red-600 dark:text-red-400 font-bold font-mono'
                                  : 'font-mono font-semibold'
                              }
                            >
                              -{needed} {ing.unit}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-black/80 dark:text-white/80">
                            <span>
                              SKU: {p?.sku || '—'} · Barcode: {p?.barcode || '—'} · {getCategoryName(p?.categoryId)}
                            </span>
                            <span>
                              {activeAllocs.length > 0
                                ? `App: ${approvedSum} · Used: ${usedSum} · Rem: ${allocRem} → ${allocRemAfter} ${ing.unit} (Store: ${storeAvail})`
                                : `Store Avail: ${storeAvail} ${ing.unit}`}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Branch Store
                </label>
                {(() => {
                  const modalBranches =
                    produceRecipe.branchIds && produceRecipe.branchIds.length > 0
                      ? allowedBranches.filter((b) => produceRecipe.branchIds!.includes(b.id))
                      : allowedBranches;
                  return (
                    <>
                      <select
                        value={prodBranchId}
                        onChange={(e) => setProdBranchId(e.target.value)}
                        disabled={modalBranches.length <= 1}
                        className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white disabled:opacity-80"
                      >
                        {modalBranches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                      {modalBranches.length === 1 && (
                        <p className="text-[11px] text-black/80 dark:text-white/80 mt-1">
                          Scoped to your permitted branch for this recipe.
                        </p>
                      )}
                    </>
                  );
                })()}
              </div>
              {canSpecial('manualRecipeOverride') && (
                <label className="flex items-center gap-2 text-xs text-black dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={manualOverride}
                    onChange={(e) => setManualOverride(e.target.checked)}
                  />
                  Manual Override (allow production even if stock threshold warns)
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProduceRecipe(null)}
                  className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{backgroundColor: 'var(--brand-btn)'}}
                  className="px-5 py-2 text-sm font-semibold rounded-xl text-white"
                >
                  {saving ? 'Preparing...' : 'Prepare into Products'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>
    </div>
  );
};
