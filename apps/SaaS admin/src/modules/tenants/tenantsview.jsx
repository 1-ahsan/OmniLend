import React, { useState, useMemo } from 'react';
import {
  Building2,
  UserCheck,
  UserX,
  AlertTriangle,
  Plus,
  Search,
  Filter,
  CheckCircle,
  PauseCircle,
  Trash2,
} from 'lucide-react';
import { Badge } from '../../components/common/badge';
import { Button } from '../../components/common/button';
import { Modal } from '../../components/common/modal';
import { ConfirmDeleteModal } from '../../components/common/confirmdeletemodal';
import { RegisterTenantModal } from './registertenantmodal';
import { TenantDetailsDrawer } from './tenantdetailsdrawer';

export const TenantsView = ({
  tenants = [],
  stats,
  onRegisterTenant,
  onSuspendTenant,
  onActivateTenant,
  onDeleteTenant,
  showToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('all');

  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [tenantToDelete, setTenantToDelete] = useState(null);
  const [tenantToSuspend, setTenantToSuspend] = useState(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendError, setSuspendError] = useState('');
  const [isSuspending, setIsSuspending] = useState(false);
  const [viewingTenant, setViewingTenant] = useState(null);

  const filterChips = [
    { id: 'all', label: 'All Tenants', count: tenants.length },
    {
      id: 'active',
      label: 'Active',
      count: tenants.filter((t) => t.status === 'Active').length,
    },
    {
      id: 'suspended',
      label: 'Suspended',
      count: tenants.filter((t) => t.status === 'Suspended').length,
    },
    {
      id: 'overdue',
      label: 'Overdue',
      count: tenants.filter((t) => t.status === 'Overdue').length,
    },
  ];

  const filteredTenants = useMemo(() => {
    return tenants.filter((t) => {
      const matchesSearch =
        t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.ownerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.ownerEmail.toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(t.id).toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      if (selectedFilter === 'all') return true;
      if (selectedFilter === 'active') return t.status === 'Active';
      if (selectedFilter === 'suspended') return t.status === 'Suspended';
      if (selectedFilter === 'overdue') return t.status === 'Overdue';

      return true;
    });
  }, [tenants, searchQuery, selectedFilter]);

  const handleRegisterSubmit = async (formData) => {
    const created = await onRegisterTenant(formData);
    showToast(`Tenant "${created.name}" registered and saved to database.`);
  };

  const openSuspendModal = (tenant) => {
    setTenantToSuspend(tenant);
    setSuspendReason('');
    setSuspendError('');
  };

  const handleSuspendConfirm = async (e) => {
    e.preventDefault();
    if (!tenantToSuspend) return;
    if (suspendReason.trim().length < 3) {
      setSuspendError('Please enter a valid suspension reason (at least 3 characters).');
      return;
    }

    setIsSuspending(true);
    try {
      const updated = await onSuspendTenant(tenantToSuspend.id, suspendReason.trim());
      showToast(`Tenant "${updated.name}" has been suspended.`, 'error');
      if (viewingTenant?.id === tenantToSuspend.id) setViewingTenant(updated);
      setTenantToSuspend(null);
    } catch (err) {
      setSuspendError(err.message || 'Failed to suspend tenant.');
    } finally {
      setIsSuspending(false);
    }
  };

  const handleActivate = async (id) => {
    try {
      const updated = await onActivateTenant(id);
      showToast(`Tenant "${updated.name}" has been reactivated.`);
      if (viewingTenant?.id === id) setViewingTenant(updated);
    } catch (err) {
      showToast(err.message || 'Failed to activate tenant.', 'error');
    }
  };

  const handleDeleteConfirm = async (id) => {
    try {
      await onDeleteTenant(id);
      showToast('Tenant was deleted from system.', 'error');
      if (viewingTenant?.id === id) setViewingTenant(null);
    } catch (err) {
      showToast(err.message || 'Failed to delete tenant.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary KPI Counter Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs hover:border-slate-300 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Registered
            </span>
            <div className="p-2 rounded-xl bg-blue-50 text-brand-600">
              <Building2 className="h-4 w-4" />
            </div>
          </div>
          <p className="font-space font-bold text-2xl sm:text-3xl text-slate-900 mt-2">
            {stats?.totalRegistered ?? tenants.length}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Total provisioned organizations</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs hover:border-slate-300 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Active
            </span>
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
              <UserCheck className="h-4 w-4" />
            </div>
          </div>
          <p className="font-space font-bold text-2xl sm:text-3xl text-emerald-600 mt-2">
            {stats?.active ?? tenants.filter((t) => t.status === 'Active').length}
          </p>
          <p className="text-[11px] text-emerald-600/80 font-medium mt-1">
            Operational in good standing
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs hover:border-slate-300 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Suspended
            </span>
            <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
              <UserX className="h-4 w-4" />
            </div>
          </div>
          <p className="font-space font-bold text-2xl sm:text-3xl text-rose-600 mt-2">
            {stats?.suspended ?? tenants.filter((t) => t.status === 'Suspended').length}
          </p>
          <p className="text-[11px] text-rose-500/80 font-medium mt-1">
            Administrative block
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs hover:border-slate-300 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Overdue
            </span>
            <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <p className="font-space font-bold text-2xl sm:text-3xl text-amber-600 mt-2">
            {stats?.overdue ?? tenants.filter((t) => t.status === 'Overdue').length}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Subscription past due date</p>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by organization name, owner, or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 text-xs sm:text-sm rounded-xl pl-10 pr-4 py-2.5 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-brand-600 focus:bg-white transition-all"
            />
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="md"
              icon={Plus}
              onClick={() => setIsRegisterOpen(true)}
            >
              Register Tenant
            </Button>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100 flex items-center gap-2 overflow-x-auto">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0 mr-1 flex items-center gap-1">
            <Filter className="h-3 w-3" /> Filter:
          </span>
          {filterChips.map((chip) => {
            const isSelected = selectedFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSelectedFilter(chip.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-150 ${isSelected
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:bg-slate-100/60'
                  }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${isSelected ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-500'
                    }`}
                >
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3 px-5">Organization & Domain</th>
                <th className="py-3 px-5">Owner / Master Account</th>
                <th className="py-3 px-4">Plan Tier</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Registered On</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTenants.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-12 text-center text-slate-400">
                    <Building2 className="h-8 w-8 mx-auto mb-2 text-slate-300" />
                    <p className="font-semibold text-slate-600 text-sm">No tenants found</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Register a new tenant organization or adjust your search filter.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredTenants.map((t) => {
                  const isSuspended = t.status === 'Suspended';

                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-4 px-5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setViewingTenant(t)}
                          className="rounded font-bold text-brand-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                        >
                          {t.name}
                        </button>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono mt-0.5">
                          <span className="text-brand-600 font-semibold">{String(t.id).slice(0, 8)}</span>
                          <span>•</span>
                          <span className="text-slate-500">{t.subdomain}</span>
                        </div>
                      </td>

                      <td className="py-4 px-5 whitespace-nowrap">
                        <div className="font-semibold text-slate-800">{t.ownerName}</div>
                        <div className="text-[11px] text-slate-400">{t.ownerEmail}</div>
                      </td>

                      <td className="py-4 px-4 whitespace-nowrap">
                        <Badge variant={t.plan}>{t.plan}</Badge>
                      </td>

                      <td className="py-4 px-4 whitespace-nowrap">
                        <Badge variant={t.status}>{t.status}</Badge>
                      </td>

                      <td className="py-4 px-4 whitespace-nowrap text-slate-600">
                        {t.registeredAt || 'N/A'}
                      </td>

                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {isSuspended ? (
                            <button
                              type="button"
                              onClick={() => handleActivate(t.id)}
                              className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition-colors flex items-center gap-1"
                              title="Reactivate Tenant"
                            >
                              <CheckCircle className="h-3.5 w-3.5" />
                              Activate
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openSuspendModal(t)}
                              className="px-2.5 py-1 text-xs font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200 transition-colors flex items-center gap-1"
                              title="Suspend Tenant"
                            >
                              <PauseCircle className="h-3.5 w-3.5" />
                              Suspend
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setTenantToDelete(t)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Delete Tenant"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Showing <strong className="text-slate-800">{filteredTenants.length}</strong> of{' '}
            <strong className="text-slate-800">{tenants.length}</strong> registered tenant accounts
          </span>
        </div>
      </div>

      {/* Register Tenant Modal */}
      <RegisterTenantModal
        isOpen={isRegisterOpen}
        onClose={() => setIsRegisterOpen(false)}
        onRegister={handleRegisterSubmit}
      />

      {/* Suspend Reason Modal */}
      <Modal
        isOpen={!!tenantToSuspend}
        onClose={() => setTenantToSuspend(null)}
        title="Suspend Tenant Organization"
        subtitle={tenantToSuspend ? `Suspend access for ${tenantToSuspend.name}` : ''}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSuspendConfirm} className="space-y-4 text-xs">
          <div>
            <label htmlFor="suspendReason" className="block font-semibold text-slate-700 mb-1.5">
              Suspension Reason <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="suspendReason"
              rows={3}
              value={suspendReason}
              onChange={(e) => {
                setSuspendReason(e.target.value);
                if (suspendError) setSuspendError('');
              }}
              placeholder="e.g. Unpaid monthly subscription invoice past due date"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white"
            />
            {suspendError && <p className="text-rose-600 mt-1">{suspendError}</p>}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setTenantToSuspend(null)} disabled={isSuspending}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" isLoading={isSuspending}>
              Confirm Suspension
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={!!tenantToDelete}
        onClose={() => setTenantToDelete(null)}
        tenant={tenantToDelete}
        onConfirm={handleDeleteConfirm}
      />

      {/* Slide-over Tenant Details Drawer */}
      <TenantDetailsDrawer
        tenant={viewingTenant}
        isOpen={!!viewingTenant}
        onClose={() => setViewingTenant(null)}
        onSuspendRequest={(t) => {
          setViewingTenant(null);
          openSuspendModal(t);
        }}
        onActivate={handleActivate}
        onDeleteRequest={(t) => {
          setViewingTenant(null);
          setTenantToDelete(t);
        }}
      />
    </div>
  );
};
