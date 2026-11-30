import React, {useState} from 'react';
import {Edit2, Plus, ShieldCheck, Trash2} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, getErrorMessage} from '../lib/api.ts';
import type {ModuleKey, Role, RolePermissions} from '../types/index.ts';
import {Modal} from '../components/ui/Modal.tsx';
import {
  TablePaginationBar,
  useTablePagination,
} from '../components/ui/TablePagination.tsx';

const MODULES_META: Array<{key: ModuleKey; label: string}> = [
  {key: 'dashboard', label: 'Dashboard'},
  {key: 'products', label: 'Products'},
  {key: 'categories', label: 'Categories'},
  {key: 'inventory', label: 'Inventory Management'},
  {key: 'requisitions', label: 'Raw Materials Module (Requests & Allocations)'},
  {key: 'recipes', label: 'Recipe & Production'},
  {key: 'purchases', label: 'Purchase Management'},
  {key: 'sales', label: 'Sales & POS'},
  {key: 'reports', label: 'Reports & Analytics'},
  {key: 'alerts', label: 'Alerts & Notifications'},
  {key: 'roles', label: 'Role Management'},
  {key: 'users', label: 'User Management'},
  {key: 'auditLogs', label: 'Audit Logs'},
  {key: 'settings', label: 'System Configuration'},
];

const ACTION_KEYS = ['view', 'create', 'update', 'delete', 'export'] as const;
const SPECIAL_KEYS = [
  'resetPassword',
  'manageUsers',
  'manualRecipeOverride',
  'viewAllStockAllocations',
  'manageApprovedRequisitions',
] as const;
const TOTAL_PRIVILEGES = MODULES_META.length * ACTION_KEYS.length + SPECIAL_KEYS.length;

function emptyPermissions(): RolePermissions {
  const modules = {} as RolePermissions['modules'];
  for (const m of MODULES_META) {
    modules[m.key] = {
      view: false,
      create: false,
      update: false,
      delete: false,
      export: false,
    };
  }
  return {
    modules,
    special: {
      resetPassword: false,
      manageUsers: false,
      manualRecipeOverride: false,
      viewAllStockAllocations: false,
      manageApprovedRequisitions: false,
    },
  };
}

export const RolesPage: React.FC = () => {
  const {data, can, refreshData} = useAuth();
  const {toast, confirm} = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Role | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [otpExpirationMinutes, setOtpExpirationMinutes] = useState('5');
  const [permissions, setPermissions] = useState<RolePermissions>(emptyPermissions);

  const roles = data?.roles || [];
  const pagination = useTablePagination(roles);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setOtpExpirationMinutes('5');
    setPermissions(emptyPermissions());
    setModalOpen(true);
  };

  const openEdit = (r: Role) => {
    setEditing(r);
    setName(r.name);
    setDescription(r.description);
    setOtpExpirationMinutes(String(r.otpExpirationMinutes ?? 5));
    const base = emptyPermissions();
    const cloned = JSON.parse(JSON.stringify(r.permissions || {}));
    setPermissions({
      modules: {...base.modules, ...(cloned.modules || {})},
      special: {...base.special, ...(cloned.special || {})},
    });
    setModalOpen(true);
  };

  const toggleCell = (
    mod: ModuleKey,
    action: 'view' | 'create' | 'update' | 'delete' | 'export'
  ) => {
    setPermissions((prev) => ({
      ...prev,
      modules: {
        ...prev.modules,
        [mod]: {
          ...prev.modules[mod],
          [action]: !prev.modules[mod][action],
        },
      },
    }));
  };

  const toggleRowAll = (mod: ModuleKey) => {
    setPermissions((prev) => {
      const cur = prev.modules[mod];
      const allOn = cur.view && cur.create && cur.update && cur.delete && cur.export;
      const next = !allOn;
      return {
        ...prev,
        modules: {
          ...prev.modules,
          [mod]: {
            view: next,
            create: next,
            update: next,
            delete: next,
            export: next,
          },
        },
      };
    });
  };

  const selectAllPrivileges = () => {
    const allModules = {} as RolePermissions['modules'];
    for (const m of MODULES_META) {
      allModules[m.key] = {
        view: true,
        create: true,
        update: true,
        delete: true,
        export: true,
      };
    }
    setPermissions({
      modules: allModules,
      special: {
        resetPassword: true,
        manageUsers: true,
        manualRecipeOverride: true,
        viewAllStockAllocations: true,
        manageApprovedRequisitions: true,
      },
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const otpMins = Math.max(1, Math.min(120, Number(otpExpirationMinutes || 5)));
    try {
      if (editing) {
        await api.put(`/roles/${editing.id}`, {
          name,
          description,
          otpExpirationMinutes: otpMins,
          permissions,
        });
        toast('Role Updated', `Permissions for "${name}" updated.`, 'success');
      } else {
        await api.post('/roles', {
          name,
          description,
          otpExpirationMinutes: otpMins,
          permissions,
        });
        toast('Role Created', `New role "${name}" added.`, 'success');
      }
      setModalOpen(false);
      await refreshData();
    } catch (err) {
      toast('Save Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSoftDelete = async (r: Role) => {
    const ok = await confirm({
      title: 'Confirm Delete Role',
      message: `Are you sure you want to delete role "${r.name}"?`,
      confirmLabel: 'Confirm Delete',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/roles/${r.id}`);
      toast('Role Deleted', `"${r.name}" archived.`, 'success');
      await refreshData();
    } catch (err) {
      toast('Delete Failed', getErrorMessage(err), 'error');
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
            Dynamic Role & RBAC Matrix
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            Control module visibility, action permissions, password resets, and manual recipe overrides per role.
          </p>
        </div>

        {can('roles', 'create') && (
          <button
            type="button"
            onClick={openCreate}
            style={{backgroundColor: 'var(--brand-btn)'}}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white hover:opacity-95 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Define New Role
          </button>
        )}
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

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {pagination.paginatedItems.map((r) => {
          const grantedModulePrivs = MODULES_META.reduce(
            (sum, m) =>
              sum +
              ACTION_KEYS.filter((act) => Boolean(r.permissions?.modules?.[m.key]?.[act]))
                .length,
            0
          );
          const grantedSpecialPrivs = SPECIAL_KEYS.filter((sp) =>
            Boolean(r.permissions?.special?.[sp])
          ).length;
          const grantedPrivileges = grantedModulePrivs + grantedSpecialPrivs;

          return (
            <div
              key={r.id}
              className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck
                      className="w-5 h-5 shrink-0"
                      style={{color: 'var(--brand-primary)'}}
                    />
                    <h3
                      className="text-base font-bold"
                      style={{color: 'var(--brand-primary)'}}
                    >
                      {r.name}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1">
                    {can('roles', 'update') && (
                      <button
                        type="button"
                        onClick={() => openEdit(r)}
                        className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Edit role permissions"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    )}
                    {can('roles', 'delete') && r.id !== 'role-super-admin' && (
                      <button
                        type="button"
                        onClick={() => void handleSoftDelete(r)}
                        className="p-1.5 rounded-lg text-black dark:text-white hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        title="Delete role"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-2 text-xs text-black dark:text-white leading-relaxed">
                  {r.description || 'Custom enterprise RBAC role.'}
                </p>
              </div>

              <div className="pt-3 border-t border-[var(--brand-primary)]/30 flex items-center justify-between text-xs text-black dark:text-white">
                <span className="font-mono font-medium">
                  {grantedPrivileges}/{TOTAL_PRIVILEGES} Privileges · OTP: {r.otpExpirationMinutes ?? 5}m
                </span>
                <span className="font-medium">{r.isSystem ? 'System Default' : 'Custom Role'}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Define / Edit Role Matrix Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Role — ${editing.name}` : 'Define New Role'}
        subtitle="Turn each module and action privilege on or off for this role."
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Role Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Branch Supervisor"
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Description of the Role
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Summarize responsibilities and scope"
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                OTP Expiration (Minutes)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                required
                value={otpExpirationMinutes}
                onChange={(e) => setOtpExpirationMinutes(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold" style={{color: 'var(--brand-primary)'}}>
                Privileges
              </h3>
              <p className="text-xs text-black dark:text-white">
                Turn each permission on or off for this role.
              </p>
            </div>
            <button
              type="button"
              onClick={selectAllPrivileges}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-xl border border-[var(--brand-primary)] text-black dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Select all privileges
            </button>
          </div>

          <div className="rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white bg-white dark:bg-slate-900">
                  <th className="py-2.5 px-4">Section</th>
                  <th className="py-2.5 px-3 text-center">View</th>
                  <th className="py-2.5 px-3 text-center">Add</th>
                  <th className="py-2.5 px-3 text-center">Edit</th>
                  <th className="py-2.5 px-3 text-center">Delete</th>
                  <th className="py-2.5 px-3 text-center">Export</th>
                  <th className="py-2.5 px-3 text-center">All</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--brand-primary)]/20 text-xs">
                {MODULES_META.map((m) => {
                  const row = permissions.modules[m.key];
                  const rowAll =
                    row.view && row.create && row.update && row.delete && row.export;
                  return (
                    <tr
                      key={m.key}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td
                        className="py-2.5 px-4 font-semibold"
                        style={{color: 'var(--brand-primary)'}}
                      >
                        {m.label}
                      </td>
                      {(['view', 'create', 'update', 'delete', 'export'] as const).map(
                        (act) => (
                          <td key={act} className="py-2.5 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={row[act]}
                              onChange={() => toggleCell(m.key, act)}
                              className="w-4 h-4 rounded accent-[var(--brand-primary)] cursor-pointer"
                            />
                          </td>
                        )
                      )}
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={rowAll}
                          onChange={() => toggleRowAll(m.key)}
                          className="w-4 h-4 rounded accent-[var(--brand-primary)] cursor-pointer"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4 space-y-2">
            <p className="text-xs font-semibold" style={{color: 'var(--brand-primary)'}}>
              Special Administrative Actions
            </p>
            <div className="flex flex-wrap gap-6 text-xs text-black dark:text-white">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={permissions.special.resetPassword}
                  onChange={(e) =>
                    setPermissions((p) => ({
                      ...p,
                      special: {...p.special, resetPassword: e.target.checked},
                    }))
                  }
                />
                Reset User Passwords
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={permissions.special.manageUsers}
                  onChange={(e) =>
                    setPermissions((p) => ({
                      ...p,
                      special: {...p.special, manageUsers: e.target.checked},
                    }))
                  }
                />
                Manage Users & Lockout
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={permissions.special.manualRecipeOverride}
                  onChange={(e) =>
                    setPermissions((p) => ({
                      ...p,
                      special: {...p.special, manualRecipeOverride: e.target.checked},
                    }))
                  }
                />
                Manual Recipe Stock Override
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(permissions.special.viewAllStockAllocations)}
                  onChange={(e) =>
                    setPermissions((p) => ({
                      ...p,
                      special: {...p.special, viewAllStockAllocations: e.target.checked},
                    }))
                  }
                />
                View All Staff Raw Material Allocations & Variance
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(permissions.special.manageApprovedRequisitions)}
                  onChange={(e) =>
                    setPermissions((p) => ({
                      ...p,
                      special: {...p.special, manageApprovedRequisitions: e.target.checked},
                    }))
                  }
                />
                Reverse & Edit Approved Raw Material Requests
              </label>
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
              disabled={saving}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-5 py-2 text-sm font-semibold rounded-xl text-white"
            >
              {saving ? 'Saving...' : editing ? 'Save Role' : 'Create Role'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
