import React, {useEffect, useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {
  Bell,
  Building2,
  Edit2,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import {useTheme} from '../context/ThemeContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, getErrorMessage} from '../lib/api.ts';
import type {Branch, SystemConfig} from '../types/index.ts';
import {Modal} from '../components/ui/Modal.tsx';
import {
  TablePaginationBar,
  useTablePagination,
} from '../components/ui/TablePagination.tsx';

type SettingsTab = 'company' | 'security' | 'comms' | 'theme' | 'alerts';

const BRAND_PRESETS = ['#0787F5', '#0EA5E9', '#10B981', '#6366F1', '#D97706', '#E11D48'];

export const SettingsPage: React.FC = () => {
  const {data, can, refreshData} = useAuth();
  const {theme, setMode, updateThemeColors, resetTheme} = useTheme();
  const {toast, confirm} = useToast();
  const [searchParams] = useSearchParams();

  const [tab, setTab] = useState<SettingsTab>(() => {
    const t = searchParams.get('tab');
    return t === 'alerts' || t === 'security' || t === 'comms' || t === 'theme' ? t : 'company';
  });
  const [form, setForm] = useState<SystemConfig | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'company' || t === 'security' || t === 'comms' || t === 'theme' || t === 'alerts') {
      setTab(t);
    }
  }, [searchParams]);

  // Per-role OTP expiry state
  const [roleExpiries, setRoleExpiries] = useState<Record<string, number>>({});
  const [savingRoleId, setSavingRoleId] = useState<string | null>(null);

  // Branch Modal (Add & Edit)
  const [branchModal, setBranchModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [bName, setBName] = useState('');
  const [bCode, setBCode] = useState('');
  const [bLocation, setBLocation] = useState('');
  const [bPhone, setBPhone] = useState('');
  const [bStatus, setBStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  useEffect(() => {
    if (data?.config) {
      setForm(JSON.parse(JSON.stringify(data.config)));
    }
  }, [data?.config]);

  useEffect(() => {
    if (data?.roles) {
      const map: Record<string, number> = {};
      for (const r of data.roles) {
        map[r.id] = r.otpExpirationMinutes ?? 5;
      }
      setRoleExpiries(map);
    }
  }, [data?.roles]);

  const branches = data?.branches || [];
  const roles = data?.roles || [];
  const deviceSessions = data?.deviceSessions || [];
  const branchPagination = useTablePagination(branches);
  const devicePagination = useTablePagination(deviceSessions);

  if (!form) return null;

  const canEdit = can('settings', 'update');

  const handleSaveConfig = async () => {
    setSaving(true);
    try {
      const payload: SystemConfig = {
        ...form,
        theme: {
          mode: theme.mode,
          primaryColor: theme.primaryColor,
          backgroundColor: theme.backgroundColor,
          textColor: theme.textColor,
          buttonColor: theme.buttonColor,
          sidebarBgColor: theme.sidebarBgColor,
          sidebarTextColor: theme.sidebarTextColor,
        },
      };
      await api.put('/settings', payload);
      toast('Configuration Saved', 'System settings updated across the platform.', 'success');
      await refreshData();
    } catch (err) {
      toast('Save Failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRoleOtpExpiry = async (roleId: string) => {
    const minutes = Math.max(1, Math.min(120, Number(roleExpiries[roleId] || 5)));
    setSavingRoleId(roleId);
    try {
      await api.put('/security/role-otp-expiry', {
        roleId,
        otpExpirationMinutes: minutes,
      });
      toast('Role OTP Expiry Updated', `OTP expiry set to ${minutes} minutes.`, 'success');
      await refreshData();
    } catch (err) {
      toast('Update Failed', getErrorMessage(err), 'error');
    } finally {
      setSavingRoleId(null);
    }
  };

  const openAddBranch = () => {
    setEditingBranch(null);
    setBName('');
    setBCode('');
    setBLocation('');
    setBPhone('');
    setBStatus('ACTIVE');
    setBranchModal(true);
  };

  const openEditBranch = (b: Branch) => {
    setEditingBranch(b);
    setBName(b.name);
    setBCode(b.code);
    setBLocation(b.location);
    setBPhone(b.phone);
    setBStatus(b.status);
    setBranchModal(true);
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingBranch) {
        await api.put(`/branches/${editingBranch.id}`, {
          name: bName,
          code: bCode,
          location: bLocation,
          phone: bPhone,
          status: bStatus,
        });
        toast('Branch Updated', `${bName} (${bCode.toUpperCase()}) updated.`, 'success');
      } else {
        await api.post('/branches', {
          name: bName,
          code: bCode,
          location: bLocation,
          phone: bPhone,
        });
        toast('Branch Added', `${bName} (${bCode.toUpperCase()}) created.`, 'success');
      }
      setBranchModal(false);
      await refreshData();
    } catch (err) {
      toast('Error', getErrorMessage(err), 'error');
    }
  };

  const handleDeleteBranch = async (b: Branch) => {
    const ok = await confirm({
      title: 'Confirm Delete Branch',
      message: `Are you sure you want to delete branch "${b.name}" (${b.code})?`,
      confirmLabel: 'Confirm Delete',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/branches/${b.id}`);
      toast('Branch Deleted', `${b.name} archived.`, 'success');
      await refreshData();
    } catch (err) {
      toast('Error', getErrorMessage(err), 'error');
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
            System Configuration & Theme Studio
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-white mt-1">
            Configure company profile, branches, OTP/security policies, SMS gateway, colors, and alert rules.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveConfig()}
            style={{backgroundColor: 'var(--brand-btn)'}}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 w-fit">
        {[
          {id: 'company', label: 'Company & Branches', icon: Building2},
          {id: 'security', label: 'Security & Devices', icon: Shield},
          {id: 'comms', label: 'SMS Gateway', icon: Smartphone},
          {id: 'theme', label: 'Color & Theme', icon: Palette},
          {id: 'alerts', label: 'Alerts & Rules', icon: Bell},
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as SettingsTab)}
              style={
                active
                  ? {backgroundColor: 'var(--brand-primary)', color: '#ffffff'}
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap ${
                active ? '' : 'text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: COMPANY & BRANCHES */}
      {tab === 'company' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-bold" style={{color: 'var(--brand-primary)'}}>
              Company Information
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.company.name}
                  onChange={(e) =>
                    setForm({...form, company: {...form.company, name: e.target.value}})
                  }
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Tagline
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.company.tagline}
                  onChange={(e) =>
                    setForm({...form, company: {...form.company, tagline: e.target.value}})
                  }
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Phone
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.company.phone}
                  onChange={(e) =>
                    setForm({...form, company: {...form.company, phone: e.target.value}})
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Email
                </label>
                <input
                  type="email"
                  disabled={!canEdit}
                  value={form.company.email}
                  onChange={(e) =>
                    setForm({...form, company: {...form.company, email: e.target.value}})
                  }
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  TIN / Tax ID
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.company.tin}
                  onChange={(e) =>
                    setForm({...form, company: {...form.company, tin: e.target.value}})
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Currency
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.company.currency}
                  onChange={(e) =>
                    setForm({...form, company: {...form.company, currency: e.target.value}})
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Headquarters Address
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.company.address}
                  onChange={(e) =>
                    setForm({...form, company: {...form.company, address: e.target.value}})
                  }
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold" style={{color: 'var(--brand-primary)'}}>
                Multi-Branch Stores
              </h2>
              {canEdit && (
                <button
                  type="button"
                  onClick={openAddBranch}
                  style={{backgroundColor: 'var(--brand-btn)'}}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-xl"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Branch
                </button>
              )}
            </div>
            <TablePaginationBar
              totalItems={branchPagination.totalItems}
              startRecord={branchPagination.startRecord}
              endRecord={branchPagination.endRecord}
              currentPage={branchPagination.currentPage}
              totalPages={branchPagination.totalPages}
              pageSize={branchPagination.pageSize}
              onPageSizeChange={branchPagination.setPageSize}
              onPageChange={branchPagination.setCurrentPage}
            />
            <div className="divide-y divide-[var(--brand-primary)]/20">
              {branchPagination.paginatedItems.map((b) => (
                <div key={b.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-black dark:text-white">
                      {b.name}{' '}
                      <span className="font-mono text-xs text-black dark:text-white">
                        ({b.code})
                      </span>
                      {b.status === 'INACTIVE' && (
                        <span className="ml-2 text-xs font-medium text-amber-600 dark:text-amber-400">
                          · Inactive
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-black dark:text-white">
                      {b.location} · {b.phone}
                    </p>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditBranch(b)}
                        className="p-1.5 rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Edit branch"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      {!b.isMain && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteBranch(b)}
                          className="p-1.5 rounded-lg text-black dark:text-white hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          title="Delete branch"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SECURITY & DEVICE HISTORY */}
      {tab === 'security' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold" style={{color: 'var(--brand-primary)'}}>
                Authentication, OTP & Password Policies
              </h2>
              <p className="text-xs text-black dark:text-white mt-0.5">
                OTP codes are dispatched simultaneously via Email and Ethiopian SMS to the user's registered contacts.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Global OTP Verification
                </label>
                <select
                  disabled={!canEdit}
                  value={form.security.globalOtpEnabled ? 'ON' : 'OFF'}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      security: {
                        ...form.security,
                        globalOtpEnabled: e.target.value === 'ON',
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                >
                  <option value="OFF">OFF (Per-User Setting)</option>
                  <option value="ON">ON (Enforce for All Users)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Default OTP Expiry (Minutes)
                </label>
                <input
                  type="number"
                  min="1"
                  max="120"
                  disabled={!canEdit}
                  value={form.security.otpExpirationMinutes ?? 5}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      security: {
                        ...form.security,
                        otpExpirationMinutes: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Session Timeout (Minutes)
                </label>
                <input
                  type="number"
                  min="5"
                  disabled={!canEdit}
                  value={form.security.sessionTimeoutMinutes}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      security: {
                        ...form.security,
                        sessionTimeoutMinutes: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  JWT Token Expiration (Hours)
                </label>
                <input
                  type="number"
                  min="1"
                  disabled={!canEdit}
                  value={form.security.jwtExpirationHours}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      security: {
                        ...form.security,
                        jwtExpirationHours: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Login Attempt Limit
                </label>
                <input
                  type="number"
                  min="2"
                  disabled={!canEdit}
                  value={form.security.maxLoginAttempts}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      security: {
                        ...form.security,
                        maxLoginAttempts: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Account Lockout (Minutes)
                </label>
                <input
                  type="number"
                  min="1"
                  disabled={!canEdit}
                  value={form.security.lockoutMinutes}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      security: {
                        ...form.security,
                        lockoutMinutes: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Min Password Length
                </label>
                <input
                  type="number"
                  min="6"
                  disabled={!canEdit}
                  value={form.security.passwordPolicy.minLength}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      security: {
                        ...form.security,
                        passwordPolicy: {
                          ...form.security.passwordPolicy,
                          minLength: Number(e.target.value),
                        },
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Password Expiry (Days)
                </label>
                <input
                  type="number"
                  min="15"
                  disabled={!canEdit}
                  value={form.security.passwordPolicy.expiryDays}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      security: {
                        ...form.security,
                        passwordPolicy: {
                          ...form.security.passwordPolicy,
                          expiryDays: Number(e.target.value),
                        },
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
            </div>
          </div>

          {/* Per-Role OTP Expiration Configuration */}
          {roles.length > 0 && (
            <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold" style={{color: 'var(--brand-primary)'}}>
                  Role-Based OTP Expiration (Minutes)
                </h3>
                <p className="text-xs text-black dark:text-white mt-0.5">
                  Configure how long OTP verification codes remain valid for each role.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {roles.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <p
                        className="text-xs font-semibold truncate"
                        style={{color: 'var(--brand-primary)'}}
                      >
                        {r.name}
                      </p>
                      <p className="text-[11px] text-black dark:text-white">
                        Current: {r.otpExpirationMinutes ?? 5} min
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min={1}
                        max={120}
                        disabled={!canEdit}
                        value={roleExpiries[r.id] ?? r.otpExpirationMinutes ?? 5}
                        onChange={(e) =>
                          setRoleExpiries((prev) => ({
                            ...prev,
                            [r.id]: Number(e.target.value),
                          }))
                        }
                        className="w-16 px-2 py-1 text-xs font-mono rounded-lg border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                      />
                      {canEdit && (
                        <button
                          type="button"
                          disabled={savingRoleId === r.id}
                          onClick={() => void handleSaveRoleOtpExpiry(r.id)}
                          style={{backgroundColor: 'var(--brand-btn)'}}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg text-white hover:opacity-95 disabled:opacity-50"
                        >
                          {savingRoleId === r.id ? '...' : 'Set'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Device Login History */}
          <div className="space-y-3">
            <TablePaginationBar
              totalItems={devicePagination.totalItems}
              startRecord={devicePagination.startRecord}
              endRecord={devicePagination.endRecord}
              currentPage={devicePagination.currentPage}
              totalPages={devicePagination.totalPages}
              pageSize={devicePagination.pageSize}
              onPageSizeChange={devicePagination.setPageSize}
              onPageChange={devicePagination.setCurrentPage}
            />
            <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 overflow-x-auto">
              <div className="px-5 py-3.5 border-b border-[var(--brand-primary)]/30">
                <h3 className="text-sm font-bold" style={{color: 'var(--brand-primary)'}}>
                  Device Login History
                </h3>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--brand-primary)]/30 text-black dark:text-white">
                    <th className="py-3 px-4">Username</th>
                    <th className="py-3 px-4">IP Address</th>
                    <th className="py-3 px-4">Device</th>
                    <th className="py-3 px-4">Browser</th>
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--brand-primary)]/20 text-black dark:text-white">
                  {devicePagination.paginatedItems.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 px-4 font-mono font-semibold">@{d.username}</td>
                    <td className="py-2.5 px-4 font-mono">{d.ipAddress}</td>
                    <td className="py-2.5 px-4">{d.device}</td>
                    <td className="py-2.5 px-4">{d.browser}</td>
                    <td className="py-2.5 px-4">{d.location}</td>
                    <td
                      className={`py-2.5 px-4 font-semibold ${
                        d.status === 'SUCCESS'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : d.status === 'FAILED'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {d.status}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-black dark:text-white">
                      {new Date(d.loginAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ETHIOPIAN SMS GATEWAY */}
      {tab === 'comms' && (
        <div className="max-w-2xl rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold" style={{color: 'var(--brand-primary)'}}>
              Ethiopian SMS Gateway Configuration
            </h2>
            <p className="text-xs text-black dark:text-white mt-1">
              OTP codes and critical notifications are dispatched to both user Email (via server environment SMTP) and Ethiopian SMS simultaneously.
            </p>
          </div>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Provider Name
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.sms.providerName}
                onChange={(e) =>
                  setForm({...form, sms: {...form.sms, providerName: e.target.value}})
                }
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Gateway API Endpoint
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.sms.apiUrl}
                onChange={(e) =>
                  setForm({...form, sms: {...form.sms, apiUrl: e.target.value}})
                }
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  Sender ID
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.sms.senderId}
                  onChange={(e) =>
                    setForm({...form, sms: {...form.sms, senderId: e.target.value}})
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                  API Token
                </label>
                <input
                  type="password"
                  disabled={!canEdit}
                  value={form.sms.apiKey}
                  placeholder="Enter SMS gateway API key"
                  onChange={(e) =>
                    setForm({...form, sms: {...form.sms, apiKey: e.target.value}})
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: COLOR & THEME MANAGEMENT */}
      {tab === 'theme' && (
        <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold" style={{color: 'var(--brand-primary)'}}>
                Color & Theme Studio
              </h2>
              <p className="text-xs text-black dark:text-white mt-0.5">
                Default brand accent: <span className="font-mono">#0787F5</span>. Changes apply live across Login, Sidebar, Topbar, Charts, Buttons, Borders, and Modals.
              </p>
            </div>
            <button
              type="button"
              onClick={resetTheme}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-[var(--brand-primary)] text-black dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Default (#0787F5)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-2">
                Interface Mode
              </label>
              <div className="flex gap-2 p-1 rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setMode('light')}
                  style={
                    theme.mode === 'light'
                      ? {backgroundColor: 'var(--brand-primary)', color: '#ffffff'}
                      : undefined
                  }
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-lg ${
                    theme.mode === 'light'
                      ? ''
                      : 'text-black dark:text-white'
                  }`}
                >
                  Light Mode
                </button>
                <button
                  type="button"
                  onClick={() => setMode('dark')}
                  style={
                    theme.mode === 'dark'
                      ? {backgroundColor: 'var(--brand-primary)', color: '#ffffff'}
                      : undefined
                  }
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-lg ${
                    theme.mode === 'dark'
                      ? ''
                      : 'text-black dark:text-white'
                  }`}
                >
                  Dark Mode
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-2">
                Primary Brand Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={theme.primaryColor}
                  onChange={(e) => updateThemeColors({primaryColor: e.target.value})}
                  className="w-10 h-9 rounded-lg cursor-pointer border border-[var(--brand-primary)]"
                />
                <input
                  type="text"
                  value={theme.primaryColor}
                  onChange={(e) => updateThemeColors({primaryColor: e.target.value})}
                  className="flex-1 px-3 py-1.5 text-xs font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
                />
              </div>
              <div className="flex gap-1.5 mt-2">
                {BRAND_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => updateThemeColors({primaryColor: hex, buttonColor: hex})}
                    className="w-5 h-5 rounded-md border border-black/15"
                    style={{backgroundColor: hex}}
                    title={hex}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-2">
                Button Color Override
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={theme.buttonColor || theme.primaryColor}
                  onChange={(e) => updateThemeColors({buttonColor: e.target.value})}
                  className="w-10 h-9 rounded-lg cursor-pointer border border-[var(--brand-primary)]"
                />
                <input
                  type="text"
                  value={theme.buttonColor}
                  placeholder="Inherit Primary"
                  onChange={(e) => updateThemeColors({buttonColor: e.target.value})}
                  className="flex-1 px-3 py-1.5 text-xs font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-2">
                Sidebar Background Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={
                    theme.sidebarBgColor ||
                    (theme.mode === 'dark' ? '#0f172a' : '#ffffff')
                  }
                  onChange={(e) => updateThemeColors({sidebarBgColor: e.target.value})}
                  className="w-10 h-9 rounded-lg cursor-pointer border border-[var(--brand-primary)]"
                />
                <input
                  type="text"
                  value={theme.sidebarBgColor}
                  placeholder="Default Sidebar BG"
                  onChange={(e) => updateThemeColors({sidebarBgColor: e.target.value})}
                  className="flex-1 px-3 py-1.5 text-xs font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
                />
                {theme.sidebarBgColor && (
                  <button
                    type="button"
                    onClick={() => updateThemeColors({sidebarBgColor: ''})}
                    className="px-2 py-1.5 text-[11px] rounded-lg border border-[var(--brand-primary)] text-black dark:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-2">
                Sidebar Text Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={
                    theme.sidebarTextColor ||
                    (theme.mode === 'dark' ? '#ffffff' : '#000000')
                  }
                  onChange={(e) => updateThemeColors({sidebarTextColor: e.target.value})}
                  className="w-10 h-9 rounded-lg cursor-pointer border border-[var(--brand-primary)]"
                />
                <input
                  type="text"
                  value={theme.sidebarTextColor}
                  placeholder="Default Sidebar Text"
                  onChange={(e) => updateThemeColors({sidebarTextColor: e.target.value})}
                  className="flex-1 px-3 py-1.5 text-xs font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
                />
                {theme.sidebarTextColor && (
                  <button
                    type="button"
                    onClick={() => updateThemeColors({sidebarTextColor: ''})}
                    className="px-2 py-1.5 text-[11px] rounded-lg border border-[var(--brand-primary)] text-black dark:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-2">
                Workspace Background / Text Override
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={theme.backgroundColor}
                  placeholder="BG hex (optional)"
                  onChange={(e) => updateThemeColors({backgroundColor: e.target.value})}
                  className="w-1/2 px-2.5 py-1.5 text-xs font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
                />
                <input
                  type="text"
                  value={theme.textColor}
                  placeholder="Text hex"
                  onChange={(e) => updateThemeColors({textColor: e.target.value})}
                  className="w-1/2 px-2.5 py-1.5 text-xs font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: ALERTS & RULES */}
      {tab === 'alerts' && (
        <div className="space-y-6">
          {/* Stock Health Threshold Reference & Default Reorder Rule */}
          <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold flex items-center gap-2" style={{color: 'var(--brand-primary)'}}>
                <Bell className="w-4 h-4" style={{color: 'var(--brand-primary)'}} />
                Stock Health Rules & Threshold Configuration
              </h2>
              <span className="text-[11px] font-mono text-black dark:text-white">
                Evaluated per branch against each Product&apos;s Reorder Level
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30 p-3.5 space-y-1">
                <p className="font-bold text-emerald-700 dark:text-emerald-300">Healthy Stock</p>
                <p className="font-mono text-[11px] text-black dark:text-white">
                  Branch Qty &gt; Reorder Level
                </p>
                <p className="text-[11px] text-black dark:text-white opacity-85">
                  Example: Reorder Level = 10 KG → 11+ KG is Healthy (no alert).
                </p>
              </div>
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30 p-3.5 space-y-1">
                <p className="font-bold text-amber-700 dark:text-amber-300">Low Stock / Reorder</p>
                <p className="font-mono text-[11px] text-black dark:text-white">
                  0 &lt; Branch Qty &le; Reorder Level
                </p>
                <p className="text-[11px] text-black dark:text-white opacity-85">
                  Example: Reorder Level = 10 KG → 1–10 KG triggers Low Stock / Auto Reorder.
                </p>
              </div>
              <div className="rounded-xl border border-red-300 bg-red-50/70 dark:border-red-800 dark:bg-red-950/30 p-3.5 space-y-1">
                <p className="font-bold text-red-700 dark:text-red-300">Out of Stock (Critical)</p>
                <p className="font-mono text-[11px] text-black dark:text-white">
                  Branch Qty &le; 0
                </p>
                <p className="text-[11px] text-black dark:text-white opacity-85">
                  Triggers immediate Critical Out-of-Stock notification for that branch.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs font-semibold mb-1 text-black dark:text-white">
                  Default Reorder Level for New Products (Safety Qty)
                </label>
                <input
                  type="number"
                  min="0"
                  disabled={!canEdit}
                  value={form.notifications.defaultReorderLevel ?? 10}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      notifications: {
                        ...form.notifications,
                        defaultReorderLevel: Math.max(0, Number(e.target.value)),
                      },
                    })
                  }
                  className="w-48 px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
                <p className="text-[11px] text-black dark:text-white mt-1 opacity-80">
                  Pre-fills Safety Reorder Level when creating new items in Products (editable per item).
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-black dark:text-white">
                  Near Expiry Warning Window (Days)
                </label>
                <input
                  type="number"
                  min="1"
                  disabled={!canEdit}
                  value={form.notifications.nearExpiryDays}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      notifications: {
                        ...form.notifications,
                        nearExpiryDays: Math.max(1, Number(e.target.value)),
                      },
                    })
                  }
                  className="w-48 px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 disabled:opacity-70"
                />
                <p className="text-[11px] text-black dark:text-white mt-1 opacity-80">
                  Batches expiring within this number of days appear in Stock Health &amp; Near Expiry alerts.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Per-Alert Rules */}
            <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-6 space-y-3">
              <h3 className="text-sm font-bold" style={{color: 'var(--brand-primary)'}}>
                Per-Alert Rule Controls (Enable / Disable Individually)
              </h3>
              <div className="space-y-3 text-xs text-black dark:text-white">
                {[
                  {
                    key: 'lowStockAlerts' as const,
                    title: 'Low Stock Alerts',
                    desc: 'Alert when a branch product drops to or below its Reorder Level (> 0).',
                  },
                  {
                    key: 'outOfStockAlerts' as const,
                    title: 'Out of Stock Alerts',
                    desc: 'Critical alert when a branch product balance hits 0.',
                  },
                  {
                    key: 'autoReorderTrigger' as const,
                    title: 'Auto Reorder Trigger Conversion',
                    desc: 'Classify Low Stock warnings as Reorder Triggers with one-click Reorder shortcut.',
                  },
                  {
                    key: 'nearExpiryAlerts' as const,
                    title: 'Near Expiry Batch Alerts',
                    desc: 'Warn before perishable ingredient or finished batch expiry dates.',
                  },
                  {
                    key: 'lossVarianceAlerts' as const,
                    title: 'Raw Material Loss Variance Alerts',
                    desc: 'Warn when closing a salesperson allocation records a LOSS variance.',
                  },
                  {
                    key: 'failedLoginAlerts' as const,
                    title: 'Failed Login Security Alerts',
                    desc: 'Generate security notifications on failed sign-in attempts.',
                  },
                  {
                    key: 'passwordExpiryAlerts' as const,
                    title: 'Password Expiry Alerts',
                    desc: 'Notify when a user signs in with an expired password age.',
                  },
                ].map((rule) => (
                  <label
                    key={rule.key}
                    className="flex items-start gap-3 p-2.5 rounded-xl border border-[var(--brand-primary)]/25 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={form.notifications[rule.key] !== false}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          notifications: {
                            ...form.notifications,
                            [rule.key]: e.target.checked,
                          },
                        })
                      }
                      className="mt-0.5"
                    />
                    <div>
                      <p className="font-semibold text-black dark:text-white">{rule.title}</p>
                      <p className="text-[11px] text-black dark:text-white opacity-80">{rule.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Delivery Channels */}
            <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-6 space-y-4 h-fit">
              <h3 className="text-sm font-bold" style={{color: 'var(--brand-primary)'}}>
                Notification Delivery Channels
              </h3>
              <div className="space-y-3 text-xs text-black dark:text-white">
                <label className="flex items-start gap-3 p-2.5 rounded-xl border border-[var(--brand-primary)]/25 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={form.notifications.dashboardAlerts}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        notifications: {
                          ...form.notifications,
                          dashboardAlerts: e.target.checked,
                        },
                      })
                    }
                    className="mt-0.5"
                  />
                  <div>
                    <p className="font-semibold">Dashboard &amp; Header Bell Real-Time Alerts</p>
                    <p className="text-[11px] opacity-80">
                      Master switch for in-app notification inbox and dashboard alert feed.
                    </p>
                  </div>
                </label>
                <label className="flex items-start gap-3 p-2.5 rounded-xl border border-[var(--brand-primary)]/25 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={form.notifications.emailAlerts}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        notifications: {
                          ...form.notifications,
                          emailAlerts: e.target.checked,
                        },
                      })
                    }
                    className="mt-0.5"
                  />
                  <div>
                    <p className="font-semibold">Email Alerts (SMTP)</p>
                    <p className="text-[11px] opacity-80">
                      Dispatch alert emails via configured SMTP gateway.
                    </p>
                  </div>
                </label>
                <label className="flex items-start gap-3 p-2.5 rounded-xl border border-[var(--brand-primary)]/25 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={form.notifications.smsAlerts}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        notifications: {
                          ...form.notifications,
                          smsAlerts: e.target.checked,
                        },
                      })
                    }
                    className="mt-0.5"
                  />
                  <div>
                    <p className="font-semibold">Ethiopian SMS Critical Alerts</p>
                    <p className="text-[11px] opacity-80">
                      Send SMS notices via EthioTelecom / AfroMessage gateway.
                    </p>
                  </div>
                </label>
              </div>
              {canEdit && (
                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveConfig()}
                    style={{backgroundColor: 'var(--brand-btn)'}}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save Alert Rules'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Branch Modal */}
      <Modal
        open={branchModal}
        onClose={() => setBranchModal(false)}
        title={editingBranch ? `Edit Branch — ${editingBranch.name}` : 'Add New Store Branch'}
        size="sm"
      >
        <form onSubmit={handleSaveBranch} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Branch Name
            </label>
            <input
              type="text"
              required
              value={bName}
              onChange={(e) => setBName(e.target.value)}
              placeholder="e.g. Sarbet Bakery Hub"
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Branch Code
            </label>
            <input
              type="text"
              required
              value={bCode}
              onChange={(e) => setBCode(e.target.value)}
              placeholder="GM-SARB"
              className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Location
            </label>
            <input
              type="text"
              value={bLocation}
              onChange={(e) => setBLocation(e.target.value)}
              placeholder="e.g. Addis Ababa, Sarbet"
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-1">
              Phone
            </label>
            <input
              type="text"
              value={bPhone}
              onChange={(e) => setBPhone(e.target.value)}
              placeholder="+25111..."
              className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
            />
          </div>
          {editingBranch && (
            <div>
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                Status
              </label>
              <select
                value={bStatus}
                onChange={(e) => setBStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800"
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBranchModal(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[var(--brand-primary)] text-black dark:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white"
            >
              {editingBranch ? 'Save Branch' : 'Create Branch'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
