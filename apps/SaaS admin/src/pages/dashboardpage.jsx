import React, { useState, useEffect, useCallback } from 'react';
import { adminApi } from '../api/adminapi';
import { DashboardLayout } from '../components/layout/dashboardlayout';
import { TenantsView } from '../modules/tenants/tenantsview';
import { BillingView } from '../modules/billing/billingview';
import { AddonsView } from '../modules/addons/addonsview';
import { Toast } from '../components/common/toast';

export const DashboardPage = () => {
  const [activeSection, setActiveSection] = useState('tenants');
  const [tenants, setTenants] = useState([]);
  const [addons, setAddons] = useState([]);
  const [stats, setStats] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const [toast, setToast] = useState({ message: '', type: 'success' });

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [tenantsList, addonsList] = await Promise.all([
        adminApi.getTenants(),
        adminApi.getAddonModules(),
      ]);

      setTenants(tenantsList);
      setAddons(addonsList);
      setStats(adminApi.computeSummaryStats(tenantsList));
    } catch (err) {
      showToast('Error loading platform data: ' + err.message, 'error');
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRegisterTenant = async (formData) => {
    const created = await adminApi.createTenant(formData);
    await loadData();
    return created;
  };

  const handleSuspendTenant = async (id, reason) => {
    const updated = await adminApi.suspendTenant(id, reason);
    await loadData();
    return updated;
  };

  const handleActivateTenant = async (id) => {
    const updated = await adminApi.activateTenant(id);
    await loadData();
    return updated;
  };

  const handleDeleteTenant = async (id) => {
    const deleted = await adminApi.deleteTenant(id);
    await loadData();
    return deleted;
  };

  const handleRecordPayment = async (id, paymentData) => {
    const updated = await adminApi.recordPayment(id, paymentData);
    await loadData();
    return updated;
  };

  const handleToggleAddon = async (tenant, addonKey) => {
    const updated = await adminApi.toggleAddon(tenant, addonKey);
    await loadData();
    return updated;
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white space-y-3 font-sans">
        <div className="h-10 w-10 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
        <p className="font-space font-bold text-sm tracking-wide text-slate-300">
          Loading Omnilend IMS Admin...
        </p>
      </div>
    );
  }

  return (
    <DashboardLayout
      activeSection={activeSection}
      onSectionChange={setActiveSection}
      stats={stats}
    >
      {activeSection === 'tenants' && (
        <TenantsView
          tenants={tenants}
          stats={stats}
          onRegisterTenant={handleRegisterTenant}
          onSuspendTenant={handleSuspendTenant}
          onActivateTenant={handleActivateTenant}
          onDeleteTenant={handleDeleteTenant}
          showToast={showToast}
        />
      )}

      {activeSection === 'billing' && (
        <BillingView
          tenants={tenants}
          onRecordPayment={handleRecordPayment}
          showToast={showToast}
        />
      )}

      {activeSection === 'addons' && (
        <AddonsView
          tenants={tenants}
          addons={addons}
          onToggleAddon={handleToggleAddon}
          showToast={showToast}
        />
      )}

      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'success' })}
      />
    </DashboardLayout>
  );
};
