import React, {useMemo, useState} from 'react';
import {
  Edit2,
  KeyRound,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, getErrorMessage} from '../lib/api.ts';
import type {BranchAccessMode, PublicUser} from '../types/index.ts';
import {
  BranchFilterSelect,
  useBranchFilter,
} from '../components/ui/BranchFilterSelect.tsx';
import {Modal} from '../components/ui/Modal.tsx';
import {
  TablePaginationBar,
  useTablePagination,
} from '../components/ui/TablePagination.tsx';

export const UsersPage: React.FC = () => {
  const {data, can, canSpecial, refreshData} = useAuth();
  const {toast, confirm} = useToast();
  const {branchFilter, setBranchFilter, hasAllBranches, effectiveAllowedBranchIds} =
    useBranchFilter();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PublicUser | null>(null);
  const [resetTarget, setResetTarget] = useState<PublicUser | null>(null);
  const [tempPassword, setTempPassword] = useState('');
  const [saving, setSaving] = useState(false);

  // User form
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+2519');
  const [password, setPassword] = useState('Temp@1234');
  const [roleId, setRoleId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [branchAccessMode, setBranchAccessMode] = useState<BranchAccessMode>('SINGLE');
  const [allowedBranchIds, setAllowedBranchIds] = useState<string[]>([]);
  const [otpEnabled, setOtpEnabled] = useState(false);

  const users = data?.users || [];
  const roles = data?.roles || [];
  const branches = data?.branches || [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const isAssignedToBranch = (targetId: string) =>
        u.branchId === targetId ||
        (u.branchAccessMode === 'SELECTED' &&
          Array.isArray(u.allowedBranchIds) &&
          u.allowedBranchIds.includes(targetId));

      if (branchFilter !== 'ALL') {
        if (!isAssignedToBranch(branchFilter)) return false;
      } else if (!hasAllBranches) {
        const overlaps =
          effectiveAllowedBranchIds.has(u.branchId) ||
          (u.branchAccessMode === 'SELECTED' &&
            Array.isArray(u.allowedBranchIds) &&
            u.allowedBranchIds.some((id) => effectiveAllowedBranchIds.has(id)));
        if (!overlaps) return false;
      }

      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q)
      );
    });
  }, [users, search, branchFilter, hasAllBranches, effectiveAllowedBranchIds]);

  const pagination = useTablePagination(filtered);

  const isSuperAdminRole = (rId: string) => {
    const r = roles.find((item) => item.id === rId);
    return (
      rId === 'role-super-admin' ||
      (r?.name || '').trim().toLowerCase() === 'super admin'
    );
  };

  const openCreate = () => {
    const defaultRoleId = roles[2]?.id || roles[0]?.id || '';
    const defaultBranchId = branches[0]?.id || '';
    setEditing(null);
    setFullName('');
    setUsername('');
    setEmail('');
    setPhone('+251911000000');
    setPassword('Guansa@123');
    setRoleId(defaultRoleId);
    setBranchId(defaultBranchId);
    setBranchAccessMode(isSuperAdminRole(defaultRoleId) ? 'ALL' : 'SINGLE');
    setAllowedBranchIds(defaultBranchId ? [defaultBranchId] : []);
    setOtpEnabled(false);
    setModalOpen(true);
  };

  const openEdit = (u: PublicUser) => {
    setEditing(u);
    setFullName(u.fullName);
    setUsername(u.username);
    setEmail(u.email);
    setPhone(u.phone);
    setRoleId(u.roleId);
    setBranchId(u.branchId);
    const mode: BranchAccessMode = isSuperAdminRole(u.roleId)
      ? 'ALL'
      : u.branchAccessMode || 'SINGLE';
    setBranchAccessMode(mode);
    setAllowedBranchIds(
      Array.from(
        new Set(
          [
            u.branchId,
            ...(Array.isArray(u.allowedBranchIds) ? u.allowedBranchIds : []),
          ].filter(Boolean)
        )
      )
    );
    setOtpEnabled(u.otpEnabled);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const effectiveMode: BranchAccessMode = isSuperAdminRole(roleId)
      ? 'ALL'
      : branchAccessMode;
    const effectiveAllowed =
      effectiveMode === 'ALL'
        ? branches.map((b) => b.id)
        : effectiveMode === 'SELECTED'
        ? Array.from(new Set([branchId, ...allowedBranchIds].filter(Boolean)))
        : [branchId].filter(Boolean);

    try {
      if (editing) {
        await api.put(`/users/${editing.id}`, {
          fullName,
          email,
          phone,
          roleId,
          branchId,
          branchAccessMode: effectiveMode,
          allowedBranchIds: effectiveAllowed,
          otpEnabled,
        });
        toast('User Updated', `${fullName} updated successfully.`, 'success');
      } else {
        await api.post('/users', {
          fullName,
          username,
          email,
          phone,
          password,
          roleId,
          branchId,
          branchAccessMode: effectiveMode,
          allowedBranchIds: effectiveAllowed,
          otpEnabled,
        });
        toast(
          'User Created',
          `${fullName} created. User must change password on first login.`,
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

  const toggleStatus = async (u: PublicUser) => {
    const next = u.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    const ok = await confirm({
      title: `${next === 'ACTIVE' ? 'Activate' : 'Disable'} User`,
      message: `Confirm changing status of "${u.fullName}" (@${u.username}) to ${next}?`,
      confirmLabel: next === 'ACTIVE' ? 'Activate' : 'Disable',
      variant: next === 'ACTIVE' ? 'primary' : 'danger',
    });
    if (!ok) return;
    try {
      await api.put(`/users/${u.id}`, {status: next});
      toast('Status Updated', `${u.fullName} is now ${next}.`, 'success');
      await refreshData();
    } catch (err) {
      toast('Update Failed', getErrorMessage(err), 'error');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setSaving(true);
    try {
      const res = await api.post<{temporaryPassword: string}>(
        `/users/${resetTarget.id}/reset-password`,
        {temporaryPassword: tempPassword}
      );
      toast(
        'Password Reset Issued',
        `Temp password for @${resetTarget.username}: ${res.data.temporaryPassword}`,
        'success'
      );
      setResetTarget(null);
      setTempPassword('');
      await refreshData();
    } catch (err) {
      toast('Reset Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSoftDelete = async (u: PublicUser) => {
    const ok = await confirm({
      title: 'Confirm Delete User',
      message: `Are you sure you want to delete "${u.fullName}" (@${u.username})? Their audit history will remain preserved.`,
      confirmLabel: 'Confirm Delete',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/users/${u.id}`);
      toast('User Deleted', `@${u.username} archived.`, 'success');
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
            User Management & Access Provisioning
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            Assign RBAC roles, branch access scopes, Ethiopian SMS/Email OTP, and issue temporary password resets.
          </p>
        </div>

        {can('users', 'create') && (
          <button
            type="button"
            onClick={openCreate}
            style={{backgroundColor: 'var(--brand-btn)'}}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white hover:opacity-95 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Create User
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-4">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-black dark:text-white absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, username, email, phone..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
          />
        </div>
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

      <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--brand-primary)]/30 text-xs font-semibold text-black dark:text-white">
              <th className="py-3.5 px-4">User</th>
              <th className="py-3.5 px-4">Contact</th>
              <th className="py-3.5 px-4">Role & Branch Scope</th>
              <th className="py-3.5 px-4">OTP</th>
              <th className="py-3.5 px-4">Status</th>
              <th className="py-3.5 px-4">Created / Last Login</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--brand-primary)]/20 text-sm">
            {pagination.paginatedItems.map((u) => {
              const mode = u.branchAccessMode || (isSuperAdminRole(u.roleId) ? 'ALL' : 'SINGLE');
              const extraBranches =
                mode === 'SELECTED'
                  ? (u.allowedBranchIds || []).map(
                      (id) => branches.find((b) => b.id === id)?.code || id
                    )
                  : [];
              return (
              <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                <td className="py-3 px-4">
                  <div className="font-semibold text-black dark:text-white">
                    {u.fullName}
                  </div>
                  <div className="text-xs font-mono text-black dark:text-white">@{u.username}</div>
                </td>
                <td className="py-3 px-4 text-xs text-black dark:text-white">
                  <div>{u.email}</div>
                  <div className="font-mono text-black dark:text-white">{u.phone}</div>
                </td>
                <td className="py-3 px-4 text-xs">
                  <div className="font-semibold" style={{color: 'var(--brand-primary)'}}>
                    {u.roleName}
                  </div>
                  <div className="text-black dark:text-white">{u.branchName}</div>
                  <div className="text-[11px] font-mono text-black dark:text-white opacity-80">
                    {mode === 'ALL'
                      ? 'Scope: All Branches'
                      : mode === 'SELECTED'
                      ? `Scope: Selected (${extraBranches.join(', ')})`
                      : 'Scope: Single Assigned Branch'}
                  </div>
                </td>
                <td className="py-3 px-4 text-xs font-mono text-black dark:text-white">
                  {u.otpEnabled ? 'ON (Email & SMS)' : 'OFF'}
                </td>
                <td className="py-3 px-4 text-xs font-semibold">
                  <span
                    className={
                      u.status === 'ACTIVE'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : u.status === 'LOCKED'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-red-600 dark:text-red-400'
                    }
                  >
                    {u.status}
                  </span>
                </td>
                <td className="py-3 px-4 text-xs font-mono text-black dark:text-white">
                  <div>
                    {new Date(u.createdAt).toLocaleDateString()} · by {u.createdBy}
                  </div>
                  <div className="text-[11px] text-black dark:text-white">
                    Last: {u.lastLogin ? new Date(u.lastLogin).toLocaleString() : 'Never'}
                  </div>
                </td>
                <td className="py-3 px-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    {canSpecial('resetPassword') && (
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(u);
                          setTempPassword(`Guansa@${Math.floor(1000 + Math.random() * 9000)}`);
                        }}
                        className="p-1.5 rounded-lg text-black dark:text-white hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                        title="Reset password (Super Admin)"
                      >
                        <KeyRound className="w-4 h-4" />
                      </button>
                    )}
                    {can('users', 'update') && (
                      <>
                        <button
                          type="button"
                          onClick={() => void toggleStatus(u)}
                          className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                          title={u.status === 'ACTIVE' ? 'Disable user' : 'Activate user'}
                        >
                          {u.status === 'ACTIVE' ? (
                            <UserX className="w-4 h-4" />
                          ) : (
                            <UserCheck className="w-4 h-4 text-emerald-600" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit user"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    {can('users', 'delete') && (
                      <button
                        type="button"
                        onClick={() => void handleSoftDelete(u)}
                        className="p-1.5 rounded-lg text-black dark:text-white hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        title="Delete user"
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
                  No users match the selected branch or search filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit User Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit User — ${editing.fullName}` : 'Create New User'}
        subtitle="Assign role, branch access scope, and OTP verification rules."
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Username
              </label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Ethiopian Phone (+251...)
              </label>
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+251911245678"
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Role
              </label>
              <select
                value={roleId}
                onChange={(e) => {
                  const nextRole = e.target.value;
                  setRoleId(nextRole);
                  if (isSuperAdminRole(nextRole)) {
                    setBranchAccessMode('ALL');
                  }
                }}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Primary Branch / Department
              </label>
              <select
                value={branchId}
                onChange={(e) => {
                  const nextBranch = e.target.value;
                  setBranchId(nextBranch);
                  setAllowedBranchIds((prev) =>
                    Array.from(new Set([nextBranch, ...prev].filter(Boolean)))
                  );
                }}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 rounded-xl border border-[var(--brand-primary)]/60 p-3.5 space-y-2.5 bg-white dark:bg-slate-800/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-black dark:text-white">
                  Branch Access Scope
                </label>
                {isSuperAdminRole(roleId) && (
                  <span className="text-[11px] font-semibold" style={{color: 'var(--brand-primary)'}}>
                    Super Admin has All Branches access
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {(
                  [
                    {id: 'SINGLE', label: 'Single Assigned Branch'},
                    {id: 'SELECTED', label: 'Selected Branches'},
                    {id: 'ALL', label: 'All Branches'},
                  ] as Array<{id: BranchAccessMode; label: string}>
                ).map((opt) => {
                  const checked =
                    (isSuperAdminRole(roleId) ? 'ALL' : branchAccessMode) === opt.id;
                  return (
                    <label
                      key={opt.id}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer ${
                        checked
                          ? 'border-[var(--brand-primary)] bg-[var(--brand-primary-soft)] font-semibold'
                          : 'border-[var(--brand-primary)]/40 text-black dark:text-white'
                      }`}
                    >
                      <input
                        type="radio"
                        name="branchAccessMode"
                        disabled={isSuperAdminRole(roleId)}
                        checked={checked}
                        onChange={() => {
                          setBranchAccessMode(opt.id);
                          if (opt.id === 'SELECTED') {
                            setAllowedBranchIds((prev) =>
                              Array.from(new Set([branchId, ...prev].filter(Boolean)))
                            );
                          }
                        }}
                      />
                      <span className="text-black dark:text-white">{opt.label}</span>
                    </label>
                  );
                })}
              </div>

              {!isSuperAdminRole(roleId) && branchAccessMode === 'SELECTED' && (
                <div className="pt-2 border-t border-[var(--brand-primary)]/20 space-y-1.5">
                  <p className="text-[11px] text-black dark:text-white">
                    Select which branches this user can access (Primary branch stays checked):
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {branches.map((b) => {
                      const isPrimary = b.id === branchId;
                      const isChecked = isPrimary || allowedBranchIds.includes(b.id);
                      return (
                        <label
                          key={b.id}
                          className="inline-flex items-center gap-2 text-xs text-black dark:text-white cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            disabled={isPrimary}
                            checked={isChecked}
                            onChange={(e) => {
                              if (isPrimary) return;
                              setAllowedBranchIds((prev) =>
                                e.target.checked
                                  ? Array.from(new Set([branchId, ...prev, b.id]))
                                  : prev.filter((id) => id !== b.id)
                              );
                            }}
                          />
                          <span>
                            {b.name} {isPrimary ? '(Primary)' : ''}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {!editing && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Initial Temporary Password (user must change on first login)
                </label>
                <input
                  type="text"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[var(--brand-primary)]/30">
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer text-black dark:text-white">
              <input
                type="checkbox"
                checked={otpEnabled}
                onChange={(e) => setOtpEnabled(e.target.checked)}
              />
              Require OTP Verification (delivered via Email & Ethiopian SMS)
            </label>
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
              {saving ? 'Saving...' : editing ? 'Save User' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Super Admin Password Reset Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Reset User Password (Admin Override)"
        subtitle={
          resetTarget
            ? `Set a temporary password for ${resetTarget.fullName} (@${resetTarget.username}). No old password required.`
            : ''
        }
        size="sm"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              The user will be forced to create a new personal password immediately upon their next login.
            </span>
          </div>
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Temporary Default Password (Auto-generated or Manual)
            </label>
            <input
              type="text"
              required
              value={tempPassword}
              onChange={(e) => setTempPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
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
              {saving ? 'Resetting...' : 'Reset Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
