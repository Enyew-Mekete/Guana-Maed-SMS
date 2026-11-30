import React, {useEffect, useMemo, useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {Edit2, FolderTree, Plus, Search, Trash2} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, getErrorMessage} from '../lib/api.ts';
import type {Category, CategoryType} from '../types/index.ts';
import {Modal} from '../components/ui/Modal.tsx';
import {ExportToolbar} from '../components/ui/ExportToolbar.tsx';
import {
  TablePaginationBar,
  useTablePagination,
} from '../components/ui/TablePagination.tsx';

export const CategoriesPage: React.FC = () => {
  const {data, can, refreshData} = useAuth();
  const {toast, confirm} = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlType = searchParams.get('type');
  const initialType: 'ALL' | CategoryType =
    urlType === 'RAW_MATERIAL' || urlType === 'PRODUCT' ? urlType : 'ALL';

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | CategoryType>(initialType);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const next: 'ALL' | CategoryType =
      urlType === 'RAW_MATERIAL' || urlType === 'PRODUCT' ? urlType : 'ALL';
    setTypeFilter(next);
  }, [urlType]);

  const handleTypeFilterChange = (next: 'ALL' | CategoryType) => {
    setTypeFilter(next);
    if (next === 'ALL') {
      setSearchParams({}, {replace: true});
    } else {
      setSearchParams({type: next}, {replace: true});
    }
  };

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryType, setCategoryType] = useState<CategoryType>('PRODUCT');
  const [parentId, setParentId] = useState<string>('');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  const categories = data?.categories || [];
  const products = data?.products || [];

  const resolveCategoryType = (cat: Category): CategoryType =>
    cat.categoryType === 'RAW_MATERIAL' ? 'RAW_MATERIAL' : 'PRODUCT';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter((c) => {
      if (typeFilter !== 'ALL' && resolveCategoryType(c) !== typeFilter) return false;
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
      );
    });
  }, [categories, search, typeFilter, statusFilter]);

  const pagination = useTablePagination(filtered);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setCategoryType(typeFilter === 'RAW_MATERIAL' ? 'RAW_MATERIAL' : 'PRODUCT');
    setParentId('');
    setStatus('ACTIVE');
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setDescription(cat.description);
    setCategoryType(resolveCategoryType(cat));
    setParentId(cat.parentId || '');
    setStatus(cat.status);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/categories/${editing.id}`, {
          name,
          description,
          categoryType,
          parentId: parentId || null,
          status,
        });
        toast('Category Updated', `${name} has been updated.`, 'success');
      } else {
        await api.post('/categories', {
          name,
          description,
          categoryType,
          parentId: parentId || null,
          status,
        });
        toast('Category Created', `${name} added to taxonomy.`, 'success');
      }
      setModalOpen(false);
      await refreshData();
    } catch (err) {
      toast('Error', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSoftDelete = async (cat: Category) => {
    const ok = await confirm({
      title: 'Confirm Delete Category',
      message: `Are you sure you want to delete "${cat.name}"? Active items referencing it will retain their historical mapping.`,
      confirmLabel: 'Confirm Delete',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/categories/${cat.id}`);
      toast('Category Deleted', `"${cat.name}" has been archived.`, 'success');
      await refreshData();
    } catch (err) {
      toast('Delete Failed', getErrorMessage(err), 'error');
    }
  };

  const exportRows = filtered.map((c) => ({
    name: c.name,
    categoryType: resolveCategoryType(c) === 'RAW_MATERIAL' ? 'Raw Material' : 'Product',
    parent: categories.find((p) => p.id === c.parentId)?.name || 'Root Category',
    productsCount: products.filter((p) => p.categoryId === c.id).length,
    status: c.status,
    description: c.description,
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{color: 'var(--brand-primary)'}}
          >
            {typeFilter === 'PRODUCT'
              ? 'Product Categories'
              : typeFilter === 'RAW_MATERIAL'
              ? 'Raw Material Categories'
              : 'Category Management'}
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            Separate hierarchies for Raw Material categories (purchases &amp; ingredients) and Product categories (Food, Soft Drink, Cold Drink, Pizza, Burger).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can('categories', 'create') && (
            <button
              type="button"
              onClick={openCreate}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white hover:opacity-95 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Category
            </button>
          )}
          <ExportToolbar
            filename="guansa-categories"
            title="Category Directory"
            columns={[
              {header: 'Category', key: 'name'},
              {header: 'Type', key: 'categoryType'},
              {header: 'Parent', key: 'parent'},
              {header: 'Items', key: 'productsCount'},
              {header: 'Status', key: 'status'},
              {header: 'Description', key: 'description'},
            ]}
            rows={exportRows}
          />
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-black dark:text-white absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search categories..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by category type"
            value={typeFilter}
            onChange={(e) => handleTypeFilterChange(e.target.value as 'ALL' | CategoryType)}
            className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white font-medium"
          >
            <option value="ALL">All Category Types</option>
            <option value="PRODUCT">Product Categories</option>
            <option value="RAW_MATERIAL">Raw Material Categories</option>
          </select>
          <select
            aria-label="Filter by category status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
            className="px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white font-medium"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>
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

      {/* Category Table */}
      <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
              <th className="py-3.5 px-4">Category Name</th>
              <th className="py-3.5 px-4">Type</th>
              <th className="py-3.5 px-4">Parent Hierarchy</th>
              <th className="py-3.5 px-4">Description</th>
              <th className="py-3.5 px-4 text-right">Items</th>
              <th className="py-3.5 px-4">Status</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm">
            {pagination.paginatedItems.map((cat) => {
              const parent = categories.find((p) => p.id === cat.parentId);
              const count = products.filter((p) => p.categoryId === cat.id).length;
              const catType = resolveCategoryType(cat);
              return (
                <tr
                  key={cat.id}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                >
                  <td className="py-3 px-4 font-semibold text-black dark:text-white">
                    <div className="flex items-center gap-2">
                      <FolderTree
                        className="w-4 h-4 shrink-0"
                        style={{color: 'var(--brand-primary)'}}
                      />
                      <span>{cat.name}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                    <span
                      className={
                        catType === 'RAW_MATERIAL'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-[#0787F5] dark:text-sky-400'
                      }
                    >
                      {catType === 'RAW_MATERIAL' ? 'Raw Material' : 'Product'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs text-black dark:text-white">
                    {parent ? `${parent.name} / ${cat.name}` : 'Root Category'}
                  </td>
                  <td className="py-3 px-4 text-xs text-black dark:text-white max-w-xs truncate">
                    {cat.description || '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-black dark:text-white">
                    {count}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium">
                    <span
                      className={
                        cat.status === 'ACTIVE'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-black dark:text-white'
                      }
                    >
                      {cat.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {can('categories', 'update') && (
                        <button
                          type="button"
                          onClick={() => openEdit(cat)}
                          className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit category"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      )}
                      {can('categories', 'delete') && (
                        <button
                          type="button"
                          onClick={() => void handleSoftDelete(cat)}
                          className="p-1.5 rounded-lg text-black dark:text-white hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          title="Delete category"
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
                  No categories match your filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Category' : 'Add New Category'}
        subtitle="Classify Raw Material categories separately from sellable Product categories."
        size="sm"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Category Type
            </label>
            <select
              value={categoryType}
              onChange={(e) => {
                const nextType = e.target.value as CategoryType;
                setCategoryType(nextType);
                const parentCat = categories.find((c) => c.id === parentId);
                if (parentCat && resolveCategoryType(parentCat) !== nextType) {
                  setParentId('');
                }
              }}
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            >
              <option value="PRODUCT">Product Category (Food, Soft Drink, Pizza, Burger)</option>
              <option value="RAW_MATERIAL">Raw Material Category (Purchases &amp; Ingredients)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Category Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                categoryType === 'RAW_MATERIAL'
                  ? 'e.g. Spices & Grains, Dairy & Eggs'
                  : 'e.g. Food, Soft Drink, Cold Drink, Pizza, Burger'
              }
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Parent Category (Optional)
            </label>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            >
              <option value="">None (Top-Level Root Category)</option>
              {categories
                .filter(
                  (c) =>
                    c.id !== editing?.id &&
                    resolveCategoryType(c) === categoryType
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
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
              disabled={saving}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white hover:opacity-95 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Category'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
