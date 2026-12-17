// ==========================================================================
// Omnilend IMS SaaS Admin — Backend API Service Layer
// ==========================================================================

import { authService } from './authService';
import { ADDON_MODULES, PACKAGE_PLANS } from '../constants/addons';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const formatDateOnly = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toISOString().split('T')[0];
};

const isDatePast = (dateStr) => {
  if (!dateStr) return false;
  const due = new Date(dateStr);
  if (Number.isNaN(due.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);
  return due < today;
};

const mapTenantFromApi = (t) => {
  const pkgKey = String(t.packageType || 'BASIC').toUpperCase();
  const planInfo = PACKAGE_PLANS[pkgKey] || PACKAGE_PLANS.BASIC;
  const rawStatus = String(t.status || 'active').toLowerCase();
  const dueDate = formatDateOnly(t.subscriptionDue);
  const isOverdue = rawStatus === 'active' && isDatePast(dueDate);

  let displayStatus = 'Active';
  if (rawStatus === 'suspended') displayStatus = 'Suspended';
  else if (rawStatus === 'cancelled') displayStatus = 'Cancelled';
  else if (rawStatus === 'trial') displayStatus = 'Trial';
  else if (isOverdue) displayStatus = 'Overdue';

  const addonList = Array.isArray(t.addonModules) ? t.addonModules : [];
  const addonsMap = {};
  ADDON_MODULES.forEach((mod) => {
    addonsMap[mod.key] = addonList.includes(mod.key);
  });

  const slug = String(t.businessName || 'tenant')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]/g, '');

  return {
    id: t.id,
    name: t.businessName,
    ownerName: t.ownerName,
    ownerPhone: t.ownerPhone || '',
    ownerEmail: t.email || '',
    ownerCnic: t.ownerCnic || '',
    headOfficeAddress: t.headOfficeAddress || '',
    subdomain: `${slug || 'tenant'}.omnilend.pk`,
    packageType: pkgKey,
    plan: planInfo.label,
    rawStatus,
    status: displayStatus,
    suspensionReason: t.suspensionReason || null,
    suspendedAt: t.suspendedAt ? formatDateOnly(t.suspendedAt) : null,
    registeredAt: formatDateOnly(t.createdAt),
    addonModules: addonList,
    addons: addonsMap,
    billing: {
      monthlyAmount: planInfo.monthlyAmount,
      currency: 'PKR',
      dueDate,
      paymentStatus: isOverdue ? 'Overdue' : 'Paid',
    },
  };
};

async function apiRequest(endpoint, options = {}) {
  const token = authService.getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error(`Unable to connect to backend server at ${API_BASE_URL}`);
  }

  const result = await response.json().catch(() => null);

  if (response.status === 401) {
    authService.logout();
    window.location.href = '/login';
    throw new Error(result?.message || 'Session expired. Please sign in again.');
  }

  if (!response.ok) {
    const error = new Error(result?.message || `Request failed (${response.status})`);
    if (result?.errors) error.fieldErrors = result.errors;
    throw error;
  }

  return result;
}

export const adminApi = {
  // GET /api/tenant
  async getTenants() {
    const res = await apiRequest('/tenant', { method: 'GET' });
    const list = Array.isArray(res?.data) ? res.data : [];
    return list.map(mapTenantFromApi);
  },

  // Static platform add-on catalog definitions
  async getAddonModules() {
    return [...ADDON_MODULES];
  },

  // POST /api/tenant
  async createTenant(formData) {
    const pkgKey = String(formData.packageType || 'STANDARD').toUpperCase();
    const defaultAddons =
      pkgKey === 'PREMIUM'
        ? ['aiPredictor', 'mdmLock', 'financialAnalytics']
        : pkgKey === 'STANDARD'
        ? ['mdmLock']
        : [];

    const payload = {
      businessName: formData.businessName.trim(),
      ownerName: formData.ownerName.trim(),
      ownerPhone: formData.ownerPhone.trim(),
      email: formData.email.trim(),
      ownerCnic: formData.ownerCnic.trim(),
      headOfficeAddress: formData.headOfficeAddress.trim(),
      packageType: pkgKey,
      subscriptionDue: formData.subscriptionDue,
      addonModules: formData.addonModules || defaultAddons,
    };

    const res = await apiRequest('/tenant', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    return mapTenantFromApi(res.data);
  },

  // PATCH /api/tenant/:id/suspend
  async suspendTenant(tenantId, reason) {
    const res = await apiRequest(`/tenant/${tenantId}/suspend`, {
      method: 'PATCH',
      body: JSON.stringify({ reason }),
    });
    return mapTenantFromApi(res.data);
  },

  // PATCH /api/tenant/:id/activate
  async activateTenant(tenantId) {
    const res = await apiRequest(`/tenant/${tenantId}/activate`, {
      method: 'PATCH',
    });
    return mapTenantFromApi(res.data);
  },

  // DELETE /api/tenant/:id
  async deleteTenant(tenantId) {
    const res = await apiRequest(`/tenant/${tenantId}`, {
      method: 'DELETE',
    });
    return res.data ? mapTenantFromApi(res.data) : { id: tenantId };
  },

  // PATCH /api/tenant/:id/payment
  async recordPayment(tenantId, { amount, paymentDate, newDueDate }) {
    const res = await apiRequest(`/tenant/${tenantId}/payment`, {
      method: 'PATCH',
      body: JSON.stringify({
        amount: Number(amount),
        paymentDate,
        newDueDate,
      }),
    });
    return mapTenantFromApi(res.data);
  },

  // PUT /api/tenant/:id (persists updated addonModules array to PostgreSQL)
  async toggleAddon(tenant, addonKey) {
    const currentList = Array.isArray(tenant.addonModules) ? tenant.addonModules : [];
    const exists = currentList.includes(addonKey);
    const updatedAddons = exists
      ? currentList.filter((k) => k !== addonKey)
      : [...currentList, addonKey];

    const res = await apiRequest(`/tenant/${tenant.id}`, {
      method: 'PUT',
      body: JSON.stringify({ addonModules: updatedAddons }),
    });

    return mapTenantFromApi(res.data);
  },

  // Compute summary metrics from real backend tenants list
  computeSummaryStats(tenants = []) {
    const totalRegistered = tenants.length;
    const active = tenants.filter((t) => t.status === 'Active').length;
    const suspended = tenants.filter((t) => t.status === 'Suspended').length;
    const overdue = tenants.filter((t) => t.status === 'Overdue').length;
    const totalMRR = tenants.reduce(
      (sum, t) => sum + (Number(t.billing?.monthlyAmount) || 0),
      0
    );

    return {
      totalRegistered,
      active,
      suspended,
      overdue,
      totalMRR,
    };
  },
};
